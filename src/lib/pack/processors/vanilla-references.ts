import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { getActiveMappings, getFallbackMappings, getTargetContext } from '../rules';
import { decodePngToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync, getPngDimensions, MAX_IMAGE_PIXELS } from './image';

const java = 'assets/minecraft/textures/';
const oldHelmet = java + 'models/armor/turtle_layer_1.png';
const metals = ['iron', 'copper', 'gold', 'diamond', 'netherite'];
const pairs = [
  { role: 'cow', je: java + 'entity/cow/cow_temperate.png', be: 'textures/entity/cow/cow_v2.png', width: 64, height: 64 },
  { role: 'helmet', je: java + 'entity/equipment/humanoid/turtle_scute.png', be: 'textures/models/armor/turtle_1.png', width: 64, height: 32 },
  { role: 'turtle', je: java + 'entity/turtle/turtle.png', be: 'textures/entity/sea_turtle.png', width: 128, height: 64 },
  { role: 'baby', je: java + 'entity/turtle/turtle_baby.png', be: 'textures/entity/turtle/sea_turtle_baby.png', width: 16, height: 16 },
  ...metals.map(material => ({
    role: 'horse' as const, material, width: 64, height: 64,
    je: java + 'entity/equipment/horse_body/' + material + '.png',
    be: 'textures/entity/horse2/armor/horse_armor_' + material + '.png',
  })),
] as const;

// BE can ship several generations of a sheet in the same pack. Only the
// active controller's slot is a source for the current Java texture.
const modelSheets = [
  { role: 'piglin', je: 'piglin/zombified_piglin', be: 'piglin/zombie_piglin', old: 'pig/pigzombie' },
  { role: 'piglin', je: 'piglin/zombified_piglin_baby', be: 'piglin/zombie_piglin_baby' },
  { role: 'bat', je: 'bat/bat', be: 'bat_v2', old: 'bat' },
  { role: 'blaze', je: 'blaze/blaze', be: 'blaze' },
  { role: 'mooshroom', je: 'cow/mooshroom_red', be: 'cow/mooshroom_v2', old: 'cow/mooshroom' },
  { role: 'mooshroom', je: 'cow/mooshroom_brown', be: 'cow/brown_mooshroom_v2', old: 'cow/brown_mooshroom' },
  { role: 'villager', je: 'villager/villager', be: 'villager2/villager', old: 'villager/villager' },
  ...['horse_brown', 'horse_white', 'horse_creamy', 'horse_chestnut', 'horse_black', 'horse_gray',
    'horse_darkbrown', 'horse_markings_white', 'horse_markings_whitefield', 'horse_markings_whitedots',
    'horse_markings_blackdots', 'horse_skeleton', 'horse_zombie', 'mule', 'donkey']
    .map(name => ({ role: 'mount', je: 'horse/' + name, be: 'horse2/' + name, old: 'horse/' + name })),
];

interface VanillaReference {
  target: string;
  width: number;
  height: number;
  custom: boolean;
  shift: number;
  retired?: string;
  model?: string;
}

function usesStandardLayer(bytes: Uint8Array, layer: string, texture: string): boolean {
  try {
    const descriptor = parseJsonc(strFromU8(bytes)) as { layers?: Record<string, { texture?: string }[]> };
    const layers = descriptor?.layers?.[layer];
    return Array.isArray(layers) && layers.length === 1 && layers[0]?.texture === 'minecraft:' + texture &&
      Object.keys(layers[0]).length === 1;
  } catch {
    return false;
  }
}

// JE 26.4 and BE 1.26.60/70. A pack
// overriding the model keeps its existing routing and original pixel layout.
export function createVanillaReferences(
  toBedrock: boolean,
  entries: Iterable<[string, Uint8Array]>,
  bindings: { identifiers: Set<string>; textures: Set<string> },
) {
  const overridden = new Set<string>();
  const present = new Set<string>();
  for (const id of bindings.identifiers) {
    const mob = id.replace(/^minecraft:/, '').replace(/(?:_baby|_v2)?[0-9]*$/, '');
    if (/^(?:zombie_pigman|zombie_piglin|zombified_piglin)$/.test(mob)) overridden.add('piglin');
    if (/^(?:horse|mule|donkey|skeleton_horse|zombie_horse)$/.test(mob)) overridden.add('mount');
    if (/^(?:bat|blaze|mooshroom|villager)$/.test(mob)) overridden.add(mob);
    if (/^(?:minecraft:)?horse(?:_armor)?[0-9]*$/i.test(id)) overridden.add('horse');
    if (/^(?:minecraft:)?(?:sea_)?turtle(?:_baby)?[0-9]*$/i.test(id)) overridden.add('turtle');
    if (/^(?:minecraft:)?cow(?:$|[0-9]|_temperate)/i.test(id)) overridden.add('cow');
    if (/^(?:minecraft:)?turtle_(?:helmet|scute)(?:$|[.0-9])/i.test(id)) overridden.add('helmet');
  }
  for (const [path, bytes] of entries) {
    if (/^(?:assets\/minecraft\/)?textures\/entity\/.+\.(?:png|tga)$/i.test(path)) {
      present.add(path.toLowerCase().replace(/\.tga$/, '.png'));
    }
    if (toBedrock) {
      const item = /^assets\/minecraft\/equipment\/([a-z_]+)\.json$/i.exec(path)?.[1];
      if (item === 'turtle_scute' && !usesStandardLayer(bytes, 'humanoid', item)) overridden.add('helmet');
      if (item && metals.includes(item) && !usesStandardLayer(bytes, 'horse_body', item)) overridden.add(item);
    } else if (/^(?:models|render_controllers)\/.+\.json$/i.test(path)) {
      const text = strFromU8(bytes);
      if (/"(?:geometry\.pig(?:lin|zombie)(?:\.baby)?(?:\.v1\.8)?|controller\.render\.zombie_pigman(?:\.v2)?)[":]/i.test(text)) overridden.add('piglin');
      if (/"(?:geometry|controller\.render)\.(?:horse|donkey|mule|zombie_horse|skeleton_horse)(?:\.v[234])?[":]/i.test(text)) overridden.add('mount');
      for (const match of text.matchAll(/"(?:geometry|controller\.render)\.(blaze|bat|mooshroom|villager)(?:[._]v\d[^"]*)?"/gi)) {
        overridden.add(match[1].toLowerCase());
      }
      if (/"(?:geometry|controller\.render)\.horse(?:\.v[234])?[":]/i.test(text)) overridden.add('horse');
      if (/"(?:geometry|controller\.render)\.turtle(?:\.baby|\.v2)?[":]/i.test(text)) overridden.add('turtle');
      if (/"(?:geometry|controller\.render)\.cow(?:\.v2|\.v3)?[":]/i.test(text)) overridden.add('cow');
      if (/"(?:geometry\.(?:player|humanoid)\.armor(?:\.helmet)?|controller\.render\.armor)[":]/i.test(text)) overridden.add('helmet');
    }
  }
  const references = new Map<string, VanillaReference>();
  for (const pair of pairs) {
    const source = toBedrock ? pair.je : pair.be;
    const mapped = getTargetContext(source, toBedrock ? 'java-to-bedrock' : 'bedrock-to-java');
    const generic = toBedrock ? source.slice('assets/minecraft/'.length) : 'assets/minecraft/' + source;
    // Upgrade only these known stale paths. Keep all other explicit mappings.
    const generated = toBedrock
      ? Object.hasOwn(getActiveMappings().java_to_bedrock, source) ||
        Object.hasOwn(getFallbackMappings().java_to_bedrock, source.replace('assets/minecraft/', 'assets/'))
      : Object.hasOwn(getActiveMappings().bedrock_to_java, source) ||
        Object.hasOwn(getFallbackMappings().bedrock_to_java, source);
    if (!mapped) continue;
    const legacy = (pair.role === 'helmet' && mapped === oldHelmet) ||
      (pair.role === 'turtle' && mapped === java + 'entity/turtle/big_sea_turtle.png') ||
      (pair.role === 'horse' && mapped === java + 'entity/horse/armor/horse_armor_' + pair.material + '.png');
    if ((generated || mapped !== generic) && !legacy) continue;
    const custom = overridden.has(pair.role === 'baby' ? 'turtle' : pair.role) ||
      (pair.role === 'horse' && overridden.has(pair.material)) ||
      bindings.textures.has(source.slice(0, -4));
    references.set(source, {
      target: custom ? mapped : toBedrock ? pair.be : pair.je,
      width: pair.width, height: pair.height, custom,
      shift: pair.role === 'turtle' && !custom ? (toBedrock ? -1 : 1) : 0,
    });
  }
  for (const { je, be, old, role } of modelSheets) {
    if (toBedrock && (role === 'mount' || role === 'villager')) continue;
    const javaPath = java + 'entity/' + je + '.png';
    const bedrockPath = 'textures/entity/' + be + '.png';
    const previous = old && 'textures/entity/' + old + '.png';
    const source = toBedrock ? javaPath : bedrockPath;
    const target = toBedrock ? bedrockPath : javaPath;
    const direction = toBedrock ? 'java-to-bedrock' : 'bedrock-to-java';
    const mapped = getTargetContext(source, direction);
    const generic = toBedrock ? source.slice('assets/minecraft/'.length) : 'assets/minecraft/' + source;
    // Only replace generic or specifically observed stale table entries.
    const stale = toBedrock ? previous : role === 'bat' ? java + 'entity/bat.png' : undefined;
    if (!mapped || (mapped !== generic && mapped !== target && mapped !== stale)) continue;
    const custom = overridden.has(role) || bindings.textures.has(source.slice(0, -4)) ||
      !!(!toBedrock && previous && bindings.textures.has(previous.slice(0, -4)));
    const side = role === 'bat' ? 32 : 64;
    const blaze = role === 'blaze' && !custom;
    const ref = {
      target: custom ? mapped : blaze && toBedrock ? target.replace(/\.png$/, '.tga') : target,
      width: side, height: blaze ? 32 : side, custom, shift: 0, model: role,
    };
    references.set(source, ref);
    if (!toBedrock && previous && (role !== 'villager' || present.has(source))) {
      const original = getTargetContext(previous, direction);
      if (original === target || original === 'assets/minecraft/' + previous) {
        references.set(previous, custom ? { ...ref, target: original } : { ...ref, retired: source });
      }
    }
    if (custom) continue;
    // A generic copy with the destination's spelling can otherwise win the
    // ZIP sort, overwrite the material, or write both blaze.png and blaze.tga.
    const alias = toBedrock ? 'assets/minecraft/' + target : target.slice('assets/minecraft/'.length);
    if (present.has(source) && alias !== source && !bindings.textures.has(alias.slice(0, -4)) &&
        getTargetContext(alias, direction) === target) {
      references.set(alias, { ...ref, retired: source });
    }
  }
  return (path: string) => references.get(path.toLowerCase().replace(/\.tga$/, '.png'));
}

export function alignVanillaSheet(bytes: Uint8Array, ref: VanillaReference): Uint8Array | null {
  if (ref.custom) return bytes;
  const dims = getPngDimensions(bytes);
  if (!dims || dims.width % ref.width !== 0 || dims.height !== dims.width / ref.width * ref.height ||
      dims.width * dims.height > MAX_IMAGE_PIXELS) return null;
  if (!ref.shift && ref.model !== 'blaze') return bytes;
  const sheet = decodePngToRgbaSync(bytes);
  if (!sheet) return null;
  if (ref.model === 'blaze') {
    // All 12 rods share the same UV net. The fixed BE TGA uses 90 for
    // every painted texel, Java uses 255. Never apply this to data maps.
    const toBedrock = ref.target.endsWith('.tga');
    let painted = 0;
    for (let i = 3; i < sheet.rgba.length; i += 4) {
      const alpha = sheet.rgba[i];
      if (!alpha) continue;
      if (alpha !== 255 && (toBedrock || alpha !== 90)) return null;
      if (painted && painted !== alpha) return null;
      painted = alpha;
      sheet.rgba[i] = toBedrock ? 90 : 255;
    }
    return (toBedrock ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(sheet.width, sheet.height, sheet.rgba);
  }
  // All 48 adult turtle faces sample Java x + 1 for Bedrock x. Move a
  // scaled texel per row, retaining the unused edge in the other margin.
  const stride = sheet.width * 4;
  const offset = stride / ref.width;
  const split = ref.shift < 0 ? offset : stride - offset;
  const row = new Uint8Array(stride);
  for (let start = 0; start < sheet.rgba.length; start += stride) {
    const src = sheet.rgba.subarray(start, start + stride);
    row.set(src.subarray(split));
    row.set(src.subarray(0, split), stride - split);
    src.set(row);
  }
  return encodeRgbaToPngSync(sheet.width, sheet.height, sheet.rgba);
}
