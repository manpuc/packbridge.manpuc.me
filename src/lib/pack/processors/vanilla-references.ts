import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { getActiveMappings, getFallbackMappings, getTargetContext } from '../rules';
import { decodePngToRgbaSync, encodeRgbaToPngSync, getPngDimensions, MAX_IMAGE_PIXELS } from './image';

const java = 'assets/minecraft/textures/';
const oldHelmet = java + 'models/armor/turtle_layer_1.png';
const pairs = [
  { role: 'cow', je: java + 'entity/cow/cow_temperate.png', be: 'textures/entity/cow/cow_v2.png', width: 64, height: 64 },
  { role: 'helmet', je: java + 'entity/equipment/humanoid/turtle_scute.png', be: 'textures/models/armor/turtle_1.png', width: 64, height: 32 },
  { role: 'turtle', je: java + 'entity/turtle/turtle.png', be: 'textures/entity/sea_turtle.png', width: 128, height: 64 },
  { role: 'baby', je: java + 'entity/turtle/turtle_baby.png', be: 'textures/entity/turtle/sea_turtle_baby.png', width: 16, height: 16 },
] as const;

interface VanillaReference {
  target: string;
  width: number;
  height: number;
  custom: boolean;
  shift: number;
}

function usesStandardHelmet(bytes: Uint8Array): boolean {
  try {
    const descriptor = parseJsonc(strFromU8(bytes)) as { layers?: { humanoid?: { texture?: string }[] } };
    const layers = descriptor?.layers?.humanoid;
    return Array.isArray(layers) && layers.length === 1 && layers[0]?.texture === 'minecraft:turtle_scute' &&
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
  let turtleOverride = false;
  let cowOverride = false;
  let helmetOverride = false;
  for (const id of bindings.identifiers) {
    if (/^(?:minecraft:)?(?:sea_)?turtle(?:_baby)?[0-9]*$/i.test(id)) turtleOverride = true;
    if (/^(?:minecraft:)?cow(?:$|[0-9]|_temperate)/i.test(id)) cowOverride = true;
    if (/^(?:minecraft:)?turtle_(?:helmet|scute)(?:$|[.0-9])/i.test(id)) helmetOverride = true;
  }
  for (const [path, bytes] of entries) {
    if (toBedrock) {
      if (path === 'assets/minecraft/equipment/turtle_scute.json' && !usesStandardHelmet(bytes)) helmetOverride = true;
    } else if (/^(?:models|render_controllers)\/.+\.json$/i.test(path)) {
      const text = strFromU8(bytes);
      if (/"(?:geometry|controller\.render)\.turtle(?:\.baby|\.v2)?[":]/i.test(text)) turtleOverride = true;
      if (/"(?:geometry|controller\.render)\.cow(?:\.v2|\.v3)?[":]/i.test(text)) cowOverride = true;
      if (/"(?:geometry\.(?:player|humanoid)\.armor(?:\.helmet)?|controller\.render\.armor)[":]/i.test(text)) helmetOverride = true;
    }
  }
  const references = new Map<string, VanillaReference>();
  for (const pair of pairs) {
    const source = toBedrock ? pair.je : pair.be;
    const mapped = getTargetContext(source, toBedrock ? 'java-to-bedrock' : 'bedrock-to-java');
    const generic = toBedrock ? source.slice('assets/minecraft/'.length) : 'assets/minecraft/' + source;
    // Preserve explicit mappings except the known legacy turtle targets.
    const generated = toBedrock
      ? Object.hasOwn(getActiveMappings().java_to_bedrock, source) ||
        Object.hasOwn(getFallbackMappings().java_to_bedrock, source.replace('assets/minecraft/', 'assets/'))
      : Object.hasOwn(getActiveMappings().bedrock_to_java, source) ||
        Object.hasOwn(getFallbackMappings().bedrock_to_java, source);
    if (!mapped) continue;
    const legacy = (pair.role === 'helmet' && mapped === oldHelmet) ||
      (pair.role === 'turtle' && mapped === java + 'entity/turtle/big_sea_turtle.png');
    if ((generated || mapped !== generic) && !legacy) continue;
    const custom = (pair.role === 'cow' ? cowOverride : pair.role === 'helmet' ? helmetOverride : turtleOverride) ||
      bindings.textures.has(source.slice(0, -4));
    references.set(source, {
      target: custom ? mapped : toBedrock ? pair.be : pair.je,
      width: pair.width, height: pair.height, custom,
      shift: pair.role === 'turtle' && !custom ? (toBedrock ? -1 : 1) : 0,
    });
  }
  return (path: string) => references.get(path.toLowerCase().replace(/\.tga$/, '.png'));
}

// All 48 adult faces sample Java x + 1 for Bedrock x. Move a scaled
// texel per row, retaining the unused edge in the opposite unused margin.
export function alignVanillaSheet(bytes: Uint8Array, ref: VanillaReference): Uint8Array | null {
  if (ref.custom) return bytes;
  const dims = getPngDimensions(bytes);
  if (!dims || dims.width % ref.width !== 0 || dims.height !== dims.width / ref.width * ref.height ||
      dims.width * dims.height > MAX_IMAGE_PIXELS) return null;
  if (!ref.shift) return bytes;
  const sheet = decodePngToRgbaSync(bytes);
  if (!sheet) return null;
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
