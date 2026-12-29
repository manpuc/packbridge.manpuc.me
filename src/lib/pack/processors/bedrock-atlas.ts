import { strFromU8, strToU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { decodeImageToRgbaSync } from './image';
import { getBedrockAtlasTile } from './animation';
import type { BedrockSource } from '../pack-input';
import { isSafePath, isUnsafeObjectKey } from '../security';
import { BEDROCK_VERSIONS, type JavaVersion } from '../versions';
import { blockParticleTiles, displayTextureFormat, driedGhastTiles, getActiveMappings, getFallbackMappings, namedAtlasSprites } from '../rules';
import { unavailableSprite } from './texture-versions';
import { classifyBedrockPbrPath, parseTextureSetJson } from './pbr';
import { PARTICLE_SHEET } from './particle-cells';
import { getBedrockModelBindings } from './model-texture-scope';
import { hasIndexedBedrockSheet, mobVersions, visitMobSheets } from './mob-sheets';

type Slot = {
  key: string;
  textures: string | string[];
  index?: number;
  legacyFlipbook?: { key: string; index: number };
  block?: string;
  face?: 'up' | 'down' | 'side';
};
export type BedrockSlots = ReadonlyMap<string, Slot>;

// The placed piston body and the carried piston use different top tiles.
const pistonTiles = {
  piston_top: 'piston_inner',
  piston_top_normal: 'piston_top_normal',
  piston_top_sticky: 'piston_top_sticky',
  piston_bottom: 'piston_bottom',
  piston_side: 'piston_side',
};

// A specific face overrides the horizontal group, then the all-face default.
// See the Bedrock blocks.json reference, "Per-face textures".
function faceKey(textures: Record<string, unknown> | string | undefined, side: string, fallback: string) {
  if (textures === undefined) return fallback;
  if (typeof textures === 'string') return textures;
  if (!textures || Array.isArray(textures) || typeof textures !== 'object') return null;
  if (Object.hasOwn(textures, side)) return textures[side];
  if (side !== 'up' && side !== 'down' && Object.hasOwn(textures, 'side')) return textures.side;
  return Object.hasOwn(textures, '*') ? textures['*'] : fallback;
}

const commands = ['command_block', 'chain_command_block', 'repeating_command_block'];
const directions = {
  front: ['north'], back: ['south'], side: ['east', 'west'], conditional: ['up', 'down'],
};
const commandStems = new Map<string, string>();
for (const name of commands) {
  for (const role of Object.keys(directions)) {
    const stem = 'textures/blocks/' + name + '_' + role;
    commandStems.set(getBedrockAtlasTile(stem), stem);
  }
}
// Fire only needs input binding here. Java → Bedrock already has both
// canonical names and must not gain new atlas output on regeneration.
const faceSprites = [...namedAtlasSprites,
  { bedrock: 'blocks/fire_0', block: 'fire', key: 'fire_0', sides: ['up', 'north', 'south', 'east', 'west'] },
  { bedrock: 'blocks/fire_1', block: 'fire', key: 'fire_1', sides: ['down'] },
];
const named = new Map(faceSprites.map(sprite => ['textures/' + sprite.bedrock, sprite]));
// All these roles are resolved by bindFace, including those visited later.
const faceFiles = new Set([
  ...named.keys(), ...commandStems.values(), ...Object.values(pistonTiles).map(id => 'textures/blocks/' + id),
  ...['top', 'bottom', 'side', 'saw'].map(id => 'textures/blocks/stonecutter2_' + id),
].map(stem => stem + '.png'));

// Java shares the base's inside and side between both piston types. A
// distinct carried face can be selected only for each type's outer cap.
function pistonFaceKeys(blocks: Record<string, any> | undefined, tile: string) {
  const face = tile === 'piston_bottom' ? 'down' : tile === 'piston_side' ? 'side' : 'up';
  const keys: unknown[] = [];
  for (const name of ['piston', 'sticky_piston']) {
    const desc = blocks?.[name] ?? blocks?.['minecraft:' + name];
    const cap = name === 'piston' ? 'piston_top_normal' : 'piston_top_sticky';
    for (const channel of ['textures', 'carried_textures']) {
      if (face === 'up' && tile !== (channel === 'textures' ? 'piston_top' : cap)) continue;
      const refs = desc?.[channel];
      if (blocks?.[name] && blocks?.['minecraft:' + name]) keys.push(null);
      else if (typeof refs === 'string') keys.push(refs);
      else if (refs === undefined) keys.push(tile);
      else if (refs && typeof refs === 'object' && !Array.isArray(refs)) keys.push(Object.hasOwn(refs, face) ? refs[face] : tile);
      else keys.push(null);
    }
  }
  return keys;
}

// File stems are the stable roles here, not the atlas keys. The selected
// samples use 5, 6 or 7 slots. No sampled layout for 1.17.0 or 1.26.71.
export function bedrockSlots(id?: string, engine?: [number, number, number]): BedrockSlots | undefined {
  const version = BEDROCK_VERSIONS.find(v => v.id === id);
  if (!version || id === '1.17.0' || id === '1.26.71') return;
  const [, minor, patch] = version.minEngineVersion;
  const slots = new Map<string, Slot>();
  const put = (key: string, textures: string[], block?: string, face?: Slot['face']) => {
    textures.forEach((path, i) => {
      if (textures.indexOf(path) !== i) return;
      slots.set(path, { key, textures: textures.length > 1 ? textures : path,
        index: textures.length > 1 ? i : undefined, block, face });
    });
  };
  const blocks = 'textures/blocks/';
  const items = 'textures/items/';
  for (const { bedrock, key } of namedAtlasSprites) put(key, ['textures/' + bedrock]);
  for (const [key, file] of Object.entries(pistonTiles)) {
    const stem = blocks + file;
    slots.set(stem, { key, textures: [stem], index: 0 });
  }
  const count = minor >= 26 ? 7 : minor >= 18 ? 6 : 5;
  for (const key of ['sword', 'pickaxe', 'shovel', 'axe', 'hoe', 'helmet', 'chestplate', 'leggings', 'boots']) {
    const armor = ['helmet', 'chestplate', 'leggings', 'boots'].includes(key);
    const types = [armor ? 'leather' : 'wood', armor ? 'chainmail' : 'stone', 'iron', 'gold', 'diamond', 'netherite', 'copper'];
    put(key, types.slice(0, count).map(m => items + m + '_' + key));
  }
  if (minor >= 26) {
    for (const m of ['wood', 'stone', 'iron', 'gold', 'diamond', 'netherite', 'copper']) {
      put(m + '_spear', [items + 'spear/' + m + '_spear']);
    }
    for (const [key, paths] of Object.entries(driedGhastTiles)) put(key, paths);
    for (const key of blockParticleTiles) put(key, ['textures/particle/' + key]);
  }

  const rocks = minor > 21 || (minor === 21 && patch >= 50);
  // 1.21.40 switched stone and dirt before the 1.21.50 magma/creaking-heart changes.
  const splitStone = rocks || (engine?.[1] === 21 && engine[2] >= 40);
  const flowers = minor > 20 || (minor === 20 && patch >= 80);
  put('turtle_shell_piece', [items + 'turtle_shell_piece']);
  if (flowers) put('armadillo_scute', [items + 'armadillo_scute']);
  if (rocks) {
    const states = minor >= 26 ? ['inactive', 'dormant', 'active'] : ['inactive', 'active'];
    for (const face of ['side', 'top']) {
      const key = 'creaking_heart_' + face;
      put(key, states.map(s => blocks + key + '_' + s), 'creaking_heart', face === 'top' ? 'up' : 'side');
    }
  }
  if (flowers) put('cherry_planks', [blocks + 'cherry_planks'], 'cherry_planks');
  const group = (flat: boolean, old: string, stems: string, keys: string, face?: Slot['face']) => {
    const images = stems.split(' ').map(s => blocks + s);
    if (!flat) put(old, images, face ? 'double_plant' : old, face);
    else keys.split(' ').forEach((key, i) => {
      const block = face ? key.replace(/_(top|bottom)$/, '') : key.replace(/^flattened_/, '');
      put(key, [images[i]], block, face);
      if (splitStone && !rocks && (old === 'stone' || old === 'dirt')) {
        slots.get(images[i])!.legacyFlipbook = { key: old, index: i };
      }
    });
  };
  group(splitStone, 'stone', 'stone stone_granite stone_granite_smooth stone_diorite stone_diorite_smooth stone_andesite stone_andesite_smooth',
    'flattened_stone granite polished_granite diorite polished_diorite andesite polished_andesite');
  group(splitStone, 'dirt', 'dirt coarse_dirt', 'flattened_dirt coarse_dirt');
  group(minor >= 26, 'planks', 'planks_oak planks_spruce planks_birch planks_jungle planks_acacia planks_big_oak',
    'oak_planks spruce_planks birch_planks jungle_planks acacia_planks dark_oak_planks');
  group(flowers, 'red_flower', 'flower_rose flower_blue_orchid flower_allium flower_houstonia flower_tulip_red flower_tulip_orange flower_tulip_white flower_tulip_pink flower_oxeye_daisy flower_cornflower flower_lily_of_the_valley',
    'poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip pink_tulip oxeye_daisy cornflower lily_of_the_valley');
  group(minor >= 26, 'yellow_flower', 'flower_dandelion', 'dandelion');
  group(minor >= 21, 'tallgrass', minor >= 21 ? 'tallgrass fern' : 'tallgrass tallgrass fern fern', 'short_grass fern');
  for (const side of ['bottom', 'top']) {
    const stems = ['sunflower', 'syringa', 'grass', 'fern', 'rose', 'paeonia'].map(s => 'double_plant_' + s + '_' + side);
    const keys = ['sunflower', 'lilac', 'tall_grass', 'large_fern', 'rose_bush', 'peony'].map(s => s + '_' + side);
    group(minor >= 21, 'double_plant_' + side, stems.join(' '), keys.join(' '), side === 'top' ? 'up' : 'down');
  }
  put('grass_top', Array(17).fill(blocks + 'grass_top'), 'grass', 'up');
  return slots;
}

const terrain = 'textures/terrain_texture.json', items = 'textures/item_texture.json';
const atlasFile = (path: string) => path.startsWith('textures/items/') ? items : terrain;
const fileKey = (path: string) => path.toLowerCase().replace(/\.tga$/, '.png');

/** Resolve duplicate references in the flattened subpack before any consumer
 * (including the grass compositor) reads a different image. Microsoft's Texture
 * Sets extension order applies to one stem, never to similarly named folders. */
export function resolveSubpackImages(
  files: Record<string, Uint8Array>, root: string, originals: ReadonlyMap<string, string>,
  hold: (path: string, bytes: Uint8Array, reason: string) => void,
  sourceId: string | undefined, target: JavaVersion, supportsSets: boolean, models: boolean,
) {
  const indexedActors = hasIndexedBedrockSheet(sourceId)
    ? ['textures/entity/trident.png', 'textures/entity/sheep/sheep.png'] : [];
  // The same reference can be supplied twice in the root alone. Resolve it
  // before splitting the sheet, not once for each Java output.
  const riptide = 'textures/entity/trident_riptide.png';
  const rootActors = models ? [...(supportsSets ? indexedActors : []), riptide] : [];
  if (!originals.size && !rootActors.some(key => files[root + key] && files[root + key.slice(0, -4) + '.tga'])) return;
  const materials = new Set<string>();
  const excludeImplicit = new Map<string, 'base' | 'selected' | 'both'>();
  const images = new Map<string, string>();
  const references = new Set<string>();
  const channels = new Set<string>();
  const actors: [string, Uint8Array][] = [];
  for (const path of Object.keys(files).sort()) {
    if (!path.startsWith(root)) continue;
    const rel = path.slice(root.length).toLowerCase();
    if (/^(?:entity|attachables)\/.+\.json$/.test(rel)) actors.push([rel, files[path]]);
    if (/^particles\/.+\.json$/.test(rel)) {
      try {
        const emitter = parseJsonc(strFromU8(files[path])) as {
          particle_effect?: { description?: { basic_render_parameters?: { texture?: unknown } } }
        } | null;
        const texture = readPath(emitter?.particle_effect?.description?.basic_render_parameters?.texture, 'particle');
        if (texture) references.add(texture);
      } catch { /* Invalid emitters do not prove a binding. */ }
    }
    if (rel !== terrain && rel !== items && rel !== 'blocks.json' && !/^textures\/(?:blocks?|items?|gui|ui|entity|particle)\//.test(rel)) continue;
    if (supportsSets && /^textures\/(?:blocks?|items?|entity|particle)\/.+\.texture_set\.json$/.test(rel)) {
      const set = parseTextureSetJson(strFromU8(files[path]));
      const dir = rel.slice(0, rel.lastIndexOf('/') + 1);
      for (const name of [set?.color, set?.normal, set?.mer, set?.heightmap]) {
        if (name) channels.add((name.startsWith('textures/') ? name : dir + name).toLowerCase() + '.png');
      }
    }
    if (/\.(?:png|tga)$/.test(rel)) images.set(rel, path);
    if (originals.has(path)) materials.add(classifyBedrockPbrPath(rel)?.baseBedrockTexturePath ?? fileKey(rel));
  }
  for (const name of getBedrockModelBindings(actors).textures) references.add(name + '.png');
  let actorSheets: Set<string> | undefined;
  function actorReference(role: string) {
    if (!actorSheets) {
      // The thrown-trident client entity and the adult sheep renderer use
      // these stems in both generations of the indexed Bedrock definitions.
      actorSheets = new Set(indexedActors);
      // The riptide material is independent of the thrown trident.
      // Only these pinned releases supply the same texture_set reference.
      if (sourceId && ['1.26.50', '1.26.60', '1.26.70'].includes(sourceId)) actorSheets.add(riptide);
      const versions = mobVersions(target, sourceId);
      if (versions && !versions.horseOnly) {
        // Unchanged slots in the pinned eight releases (cross-edition-mob-slots.tsv)
        // do not necessarily require a converter entry.
        for (const name of ['creeper/creeper', 'creeper/creeper_armor', 'zombie/zombie', 'zombie/husk',
          'zombie/drowned', versions.babies ? 'cow/cow_v2' : 'cow/cow']) {
          actorSheets.add('textures/entity/' + name + '.png');
        }
        visitMobSheets(versions, false, (_role, _java, bedrock) => {
          if (bedrock) actorSheets!.add('textures/entity/' + bedrock + '.png');
        });
      }
    }
    return actorSheets.has(role);
  }
  for (const [key, png] of images) {
    if (!key.endsWith('.png')) continue;
    const tga = images.get(key.slice(0, -4) + '.tga');
    if (!tga) continue;
    const layered = originals.has(tga) || originals.has(png);
    if (!layered && !rootActors.includes(key)) continue;
    // Determine the image format for one known reference only. A guessed
    // Java fallback name is not evidence of a Bedrock emitter or actor.
    const role = classifyBedrockPbrPath(key)?.baseBedrockTexturePath ?? key;
    const actor = role.startsWith('textures/entity/');
    const particle = role.startsWith('textures/particle/');
    const known = actor ? actorReference(role) : particle && sampledLayout(sourceId) &&
      (role === PARTICLE_SHEET + '.png' || sourceId?.startsWith('1.26.') && blockParticleTiles.has(role.slice('textures/particle/'.length, -4)));
    const unbound = (actor || particle) && !known && !references.has(role) && !channels.has(key);
    const valid = !unbound && decodeImageToRgbaSync(files[tga]);
    if (unbound || (!valid && !decodeImageToRgbaSync(files[png]))) {
      const roleName = layered ? 'subpack ' : '';
      const reason = unbound ? `Unverified ${roleName}actor or particle reference. Neither image selected`
        : `Neither ${roleName}image could be decoded`;
      excludeImplicit.set(role, 'both');
      for (const file of [png, tga]) {
        const physical = originals.get(file) ?? file;
        hold(physical, files[file], reason);
        delete files[file];
      }
      continue;
    }
    const winner = valid ? tga : png;
    const other = valid ? png : tga;
    // Implicit suffix maps from a competing color cannot be attributed to
    // the winner. Explicit texture_set references are resolved separately.
    if (originals.has(png) !== originals.has(tga)) excludeImplicit.set(key, originals.has(other) ? 'selected' : 'base');
    const physical = originals.get(other) ?? other;
    const reason = layered
      ? valid ? 'Duplicate Bedrock reference (TGA before PNG after subpack overlay)' : 'Unreadable TGA in subpack overlay. Falling back to PNG'
      : valid ? 'Duplicate Bedrock actor reference (TGA before PNG)' : 'Unreadable actor TGA. Falling back to PNG';
    hold(physical, files[other], reason + '. Using ' + (originals.get(winner) ?? winner));
    delete files[other];
  }
  return { materials, excludeImplicit, references, channels };
}

function readPath(value: unknown, extra?: 'particle' | 'entity' | 'block'): string | undefined {
  if (value && typeof value === 'object' && 'path' in value) value = value.path;
  if (typeof value !== 'string') return;
  const path = value.toLowerCase().replace(/\\/g, '/').replace(/\.(png|tga)$/, '') + '.png';
  if ((/^textures\/(?:items|blocks)\/.+/.test(path) || extra && path.startsWith('textures/' + extra + '/')) &&
      isSafePath(path) && !classifyBedrockPbrPath(path)) return path;
}

// Verified file layouts only. An unlisted engine minimum is not a sample.
// The single quartz slab has a separate bottom in 1.21.0. Later samples
// share the key with the double slab and bind it to the top image.
function sampledLayout(id?: string) {
  switch (id) {
    case '1.12.0': case '1.14.0': case '1.16.0':
      return { eggs: 'trader-only', stairs: 'bottom' };
    case '1.18.0': return { eggs: 'flat', stairs: 'top' };
    case '1.19.0': return { eggs: 'flat', stairs: 'top', sign: 'entity' };
    case '1.20.0': case '1.20.50': case '1.20.80':
      return { eggs: 'flat', stairs: 'top', sign: 'plank' };
    case '1.21.0': return { eggs: 'flat', stairs: 'top', slab: 'bottom', sign: 'plank' };
    case '1.21.50': return { eggs: 'flat', stairs: 'top', slab: 'top', sign: 'plank', modernBlocks: true };
    case '1.26.50': case '1.26.60': case '1.26.70':
      return { eggs: 'separate', stairs: 'top', slab: 'top', sign: 'plank', modernBlocks: true };
  }
}

/** Find the effective input path before color, PBR and flipbook conversion.
 * Do not assign a shared or malformed alias to whichever slot was seen last. */
export function planBedrockAtlas(
  files: Iterable<[string, Uint8Array]>, input?: BedrockSource, target?: BedrockSlots,
  targetId?: string, layered?: ReadonlySet<string>, channels?: ReadonlySet<string>,
) {
  const source = bedrockSlots(input?.schemaId, input?.engine);
  const src = input?.unlisted ? undefined : sampledLayout(input?.id);
  const docs = new Map<string, Record<string, any>>();
  const present = new Set<string>();
  const sets = new Map<string, Uint8Array>();
  const warnings = new Map<string, string>();
  const warn = (file: string, reason: string) => {
    const prior = warnings.get(file);
    if (!prior?.includes(reason)) warnings.set(file, prior ? prior + '. ' + reason : reason);
  };
  // A face can be static even if a different tile animates the very same image.
  const explicitTimingOnly = new Set<string>();
  const changed = new Map<string, Uint8Array>();
  const flipbooks = new Map<string, Slot>();
  const bound = new Map<string, {
    canonical: string; tile: string; index?: number; face?: boolean; strip?: boolean;
    peers?: { canonical: string; tile: string }[];
  }>();
  const hidden = new Set<string>();
  const held = new Map<string, string>();
  const custom = new Set<string>();
  const dropped = new Set<string>();
  const removedTiles = new Set<string>();
  const removedIndices = new Set<string>();
  for (const [path, bytes] of files) {
    const lower = path.toLowerCase();
    if (/^(?:textures\/)?flipbook_textures\.json$/.test(lower)) {
      try {
        const entries = parseJsonc(strFromU8(bytes));
        if (Array.isArray(entries)) docs.set(lower, entries);
        else if (!targetId) warnings.set(lower, 'Invalid flipbook metadata');
      } catch {
        warnings.set(lower, 'Invalid flipbook metadata. Original file preserved');
      }
    } else if (lower === items || lower === terrain || lower === 'blocks.json') {
      try {
        const doc = parseJsonc(strFromU8(bytes));
        if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error();
        // Do not spread invalid texture_data into a new atlas with numeric keys.
        if (targetId && lower !== 'blocks.json' && 'texture_data' in doc && doc.texture_data &&
            (typeof doc.texture_data !== 'object' || Array.isArray(doc.texture_data))) throw new Error();
        docs.set(lower, doc);
      } catch {
        warnings.set(lower, 'Invalid Bedrock atlas metadata. No aliases resolved');
      }
    } else if (/^textures\/(?:items|blocks|particle)\//.test(lower) ||
        (layered || !targetId && !src) && lower.startsWith('textures/block/') || targetId && lower.startsWith('textures/entity/')) {
      present.add(fileKey(lower));
      if (targetId && lower.endsWith('.texture_set.json')) sets.set(lower, bytes);
    }
  }
  const material = (stem: string) => present.has(stem + '.png') ? stem + '.png'
    : present.has(stem + '.texture_set.json') ? stem + '.texture_set.json' : undefined;
  // A minimum engine version does not establish a vanilla atlas. Use the
  // union of known layouts only to locate possible conflicts. No generation
  // or array position in that union can authorize a conversion.
  const uncertain = new Map<string, Set<string>>();
  const singleBlocks = new Map<string, string>();
  const blocks = docs.get('blocks.json');
  if (!targetId && !src && (layered || docs.has(terrain) || docs.has(items))) {
    for (const version of BEDROCK_VERSIONS) {
      for (const [stem, slot] of bedrockSlots(version.id) ?? []) {
        if (Object.hasOwn(pistonTiles, slot.key) || named.has(stem)) continue;
        const canonical = stem + '.png', file = atlasFile(stem);
        const id = !slot.face && slot.index === undefined && slot.block;
        if (id) singleBlocks.set(canonical, id);
        const consider = (path?: string) => {
          if (!path || path === canonical || atlasFile(path) !== file || !material(path.slice(0, -4))) return;
          const set = uncertain.get(canonical) ?? new Set<string>();
          if (material(stem)) set.add(canonical);
          set.add(path);
          uncertain.set(canonical, set);
        };
        if (layered && file === terrain) consider(canonical.replace('textures/blocks/', 'textures/block/'));
        const table = docs.get(file)?.texture_data;
        if (!table) continue;
        const keys = id ? [slot.key, blocks?.[id]?.textures, blocks?.['minecraft:' + id]?.textures] : [slot.key];
        for (const tile of keys) {
          if (typeof tile !== 'string' || isUnsafeObjectKey(tile)) continue;
          const value = table[tile]?.textures;
          if (Array.isArray(value) && id) {
            for (const entry of value) consider(readPath(entry, 'block'));
          } else {
            const raw = Array.isArray(value) ? value[slot.index ?? 0] : slot.index ? undefined : value;
            consider(readPath(raw, 'block'));
          }
        }
      }
    }
  }
  const output = new Map<string, Record<string, any>>();
  for (const file of [terrain, items]) {
    const table = docs.get(file)?.texture_data;
    if (!table) continue;
    if ((!source || (targetId && !target)) && Object.keys(table).some(k => !/^(still|flowing)_water(_grey)?$/.test(k))) {
      warnings.set(file, 'No verified atlas slot order for this Bedrock version');
    }
    if (targetId) output.set(file, { ...table });
  }
  function bind(sourcePath: string, canonical: string, key: string, index?: number) {
    if (bound.has(sourcePath) || (source?.has(sourcePath.slice(0, -4)) && present.has(sourcePath))) {
      warnings.set(sourcePath, 'Ambiguous atlas alias. Kept the original path instead of choosing a material');
      bound.delete(sourcePath);
    } else if (!warnings.has(sourcePath)) {
      bound.set(sourcePath, { canonical, tile: key, index });
    }
  }
  if (targetId && (!source || !target || input?.unlisted)) {
    for (const key of blockParticleTiles) {
      const path = 'textures/particle/' + key + '.png';
      if (present.has(path)) warnings.set(path, 'Unverified block particle layout. Original path preserved');
    }
  }
  const blockChanges = new Map<string, string>();
  if (source && (targetId || src) && docs.size) {
    for (const [stem, slot] of source) {
      if (Object.hasOwn(pistonTiles, slot.key) || named.has(stem)) continue; // Shared bindings resolved together below.
      const file = atlasFile(stem), table = docs.get(file)?.texture_data;
      const definitions = docs.get('blocks.json');
      const canonical = stem + '.png';
      const alt = canonical.replace('textures/blocks/', 'textures/block/');
      const layerSlot = layered && file === terrain && (layered.has(canonical) || layered.has(alt) ||
        layered.has(terrain) || layered.has('blocks.json'));
      const standard = slot.block && definitions?.[slot.block];
      const qualified = layerSlot && slot.block && definitions?.['minecraft:' + slot.block];
      const block = (standard ?? qualified)?.textures;
      const override = typeof block === 'string' ? block : slot.face && block?.[slot.face];
      const key = typeof override === 'string' ? override : slot.key;
      const idx = slot.index ?? 0;
      const next = target?.get(stem);
      if (layerSlot && present.has(alt) && ((standard && qualified) ||
          (block !== undefined && typeof override !== 'string') ||
          (key !== slot.key && (!table || !Object.hasOwn(table, key))))) {
        hidden.add(canonical);
        warn('blocks.json', 'Ambiguous or unresolved subpack block binding');
        continue;
      }
      if (isUnsafeObjectKey(key)) continue;
      if (!table || !Object.hasOwn(table, key)) {
        // A flipbook may use a vanilla slot without shipping terrain_texture.
        if (next && file === terrain && slot.key === key && !table?.[next.key] && present.has(stem + '.png')) {
          if (key !== next.key || slot.index !== next.index) flipbooks.set(key + '/' + idx + '/' + stem + '.png', next);
          // Only accept an older animation binding for the exact default image and index.
          const legacy = slot.legacyFlipbook;
          if (legacy && next.key !== legacy.key && !table?.[legacy.key] && !block) {
            flipbooks.set(legacy.key + '/' + legacy.index + '/' + stem + '.png', next);
          }
        }
        if (target && !next && key === slot.key && key.startsWith('creaking_heart_')) removedIndices.add(key + '/' + idx);
        continue;
      }
      const list = table[key]?.textures;
      // Equipment slots were appended, but the new dormant heart state was
      // inserted before active. Move references by role, not array position.
      if (next && key === slot.key && key === next.key && idx === 0 && Array.isArray(list) &&
          Array.isArray(slot.textures) && Array.isArray(next.textures) && list.length !== next.textures.length) {
        if (list.length === slot.textures.length) {
          const old = slot.textures;
          output.get(file)![key] = { ...table[key], textures: next.textures.map(p => list[old.indexOf(p)] ?? p) };
          if (list.length > next.textures.length) warnings.set(file, 'Target predates some material slots. Only supported indices retained');
        } else warnings.set(file, 'Non-standard material slot count. Original array preserved');
      }
      const particle = blockParticleTiles.has(slot.key);
      if (particle && !targetId && (Array.isArray(list) && list.length !== 1 || !list)) {
        warnings.set(file, 'Ambiguous block particle entry. No alternative chosen');
        hidden.add(stem + '.png');
        continue;
      }
      const raw = Array.isArray(list) ? list[idx] : idx === 0 ? list : undefined;
      if (raw === undefined) continue;
      const sourcePath = readPath(raw, particle ? 'particle' : layerSlot ? 'block' : undefined);
      if (!sourcePath || atlasFile(sourcePath) !== file) {
        if ((particle && !targetId) || (layerSlot && present.has(alt))) hidden.add(canonical);
        warnings.set(file, 'Unsupported texture alias or atlas entry. No substitute chosen');
        continue;
      }
      if (sourcePath !== canonical && !present.has(sourcePath) && !present.has(sourcePath.slice(0, -4) + '.texture_set.json')) {
        warnings.set(file, 'Referenced atlas image missing. An override may require the lower resource pack');
        if (present.has(canonical)) hidden.add(canonical);
        continue;
      }
      if (target) {
        if (!next) {
          if (key === slot.key && key.startsWith('creaking_heart_') && Array.isArray(list) &&
              Array.isArray(slot.textures) && list.length === slot.textures.length) {
            removedIndices.add(key + '/' + idx);
          }
          if (key === slot.key && (displayTextureFormat(canonical) || unavailableSprite(canonical, targetId)) &&
              ![...target.values()].some(v => v.key === key) && JSON.stringify(list) === JSON.stringify(slot.textures)) {
            delete output.get(file)![key];
            if (file === terrain) removedTiles.add(key);
            warnings.set(file, 'Target predates these standard atlas entries. Omitted unsupported roles');
            continue;
          }
          warnings.set(file, 'Unverified target atlas slot. Kept source definition');
          continue;
        }
        if (key !== slot.key) continue;
        if (key === next.key) {
          if (slot.index !== next.index && Array.isArray(list) && Array.isArray(slot.textures) && list.length === slot.textures.length) {
            flipbooks.set(key + '/' + idx + '/' + sourcePath, next);
          }
          continue;
        }
        const dest = output.get(file)!;
        const current = dest[next.key]?.textures;
        const position = next.index ?? 0;
        const explicit = table[next.key]?.textures;
        const other = Array.isArray(explicit) ? explicit[position] : explicit;
        if (other !== undefined && readPath(other) !== sourcePath) {
          warnings.set(file, 'Conflicting Bedrock atlas entries. Kept explicit target definition');
          continue;
        }
        flipbooks.set(key + '/' + idx + '/' + sourcePath, next);
        if (slot.block && block === slot.key && slot.block === next.block && !slot.face) {
          blockChanges.set(slot.block, next.key);
        }
        if (Array.isArray(next.textures)) {
          const refs = next.textures.map((p, i) => Array.isArray(current) ? current[i] ?? p : i === 0 && current || p);
          refs[position] = raw;
          dest[next.key] = { ...dest[next.key], textures: refs };
        } else dest[next.key] = { ...dest[next.key], textures: raw };
        continue;
      }
      if (sourcePath === canonical) continue;
      hidden.add(canonical);
      bind(sourcePath, canonical, key, particle ? 0 : slot.index);
    }
  }
  // Both keys outlived their original image paths. Keep the source files in
  // Bedrock: egg_bee is also a member of an independent atlas array.
  const newItems: Record<string, string> = {};
  const itemData = docs.get(items)?.texture_data;
  // Single-image keys confirmed in v1.26.70.3. A texture_set can use one
  // of these icons as a channel without owning its independent item output.
  if (layered && channels?.size && itemData && input?.id === '1.26.70') {
    for (const key of ['apple', 'diamond', 'iron_ingot', 'stick']) {
      const path = readPath(itemData[key]?.textures);
      const canonical = 'textures/items/' + key + '.png';
      if (!path?.startsWith('textures/items/') || path === canonical || !channels.has(path) || !present.has(path)) continue;
      const prior = bound.get(path);
      if (prior?.canonical.startsWith('textures/items/') && !prior.face) {
        (prior.peers ??= []).push({ canonical, tile: key });
      } else if (prior || Object.hasOwn(getActiveMappings().bedrock_to_java, path)) {
        warn(path, 'Shared item material. Independent item atlas alias needs verification');
        continue;
      } else bound.set(path, { canonical, tile: key });
      if (present.has(canonical)) held.set(canonical, 'Item atlas selects another color in this layer');
    }
  }
  const dst = sampledLayout(targetId);
  const sourceEggs = src?.eggs, targetEggs = dst?.eggs;
  function hasColor(stem: string) {
    const bytes = sets.get(stem + '.texture_set.json');
    if (!bytes) return present.has(stem + '.png');
    const set = parseTextureSetJson(strFromU8(bytes));
    const ref = set?.color;
    const color = ref && readPath(ref.startsWith('textures/') ? ref : stem.slice(0, stem.lastIndexOf('/') + 1) + ref,
      stem.startsWith('textures/entity/') ? 'entity' : undefined);
    return set?.colorUniform || (color && present.has(color));
  }
  const validItems = !docs.has(items) ? !warnings.has(items) : itemData && typeof itemData === 'object' && !Array.isArray(itemData);
  if (validItems || !targetId) {
    for (const id of ['bee', 'wandering_trader']) {
      const key = 'spawn_egg_' + id;
      const legacy = 'textures/items/egg_' + id.replace('_', '');
      const modern = 'textures/items/spawn_eggs/' + key;
      const unverifiedBee = id === 'bee' && (sourceEggs === 'trader-only' || targetEggs === 'trader-only');
      if (!validItems || !sourceEggs || unverifiedBee || (targetId && !targetEggs)) {
        // Both filenames match ordinary path rules, but neither proves an active tile.
        if (!targetId) {
          for (const stem of [legacy, modern]) held.set(stem + '.png', 'Unverified Bedrock spawn egg binding: ' + key);
        }
        if (unverifiedBee) continue;
        if (targetId && !itemData?.[key]) {
          for (const stem of [legacy, modern]) {
            if (present.has(stem + '.png')) warnings.set(stem + '.png', 'Unverified spawn egg layout. Original path preserved');
          }
        }
        continue;
      }
      const current = sourceEggs === 'separate' ? modern : legacy;
      const explicit = itemData && Object.hasOwn(itemData, key);
      const value = explicit ? itemData[key]?.textures : current;
      const path = readPath(Array.isArray(value) && value.length === 1 ? value[0] : value);
      if (!targetId) {
        for (const stem of [legacy, modern]) if (stem + '.png' !== path) hidden.add(stem + '.png');
      }
      if (!path || atlasFile(path) !== items) {
        warnings.set(items, 'Unsupported spawn egg alias. No substitute chosen');
        continue;
      }
      const sidecar = path.slice(0, -4) + '.texture_set.json';
      if (!present.has(path) && !present.has(sidecar)) {
        if (explicit) warnings.set(items, 'Referenced spawn egg image missing. Check the lower resource pack');
        continue;
      }
      if (!targetId) {
        bind(path, modern + '.png', key);
      } else if (!explicit && (targetEggs === 'separate' ? modern : legacy) !== current) {
        if (!hasColor(current)) {
          warnings.set(sidecar, 'Missing spawn egg color. Kept the texture set without adding an atlas entry');
          continue;
        }
        const table = output.get(items);
        if (table) table[key] = { textures: current };
        else newItems[key] = current;
        custom.add(path);
      }
    }
  }
  // Bind the underside, never rename the shared top/bottom material itself.
  const newTerrain: Record<string, string> = {};
  let newBlocks: Uint8Array | undefined;
  const quartz = 'textures/blocks/quartz_block_';
  // Bedrock's stonecutter (legacy cube) and stonecutter_block (workstation)
  // coexist. Only the latter drives Java's stonecutter. Resolve before PBR.
  if (!targetId) {
    const atlas = docs.get(terrain)?.texture_data;
    const workstation = blocks?.stonecutter_block ?? blocks?.['minecraft:stonecutter_block'];
    const faces = workstation?.textures;
    // A diagnostic on one atlas slot does not invalidate the entire file.
    const invalidAtlas = (!blocks && warnings.has('blocks.json')) ||
      (docs.has(terrain) ? !atlas || typeof atlas !== 'object' || Array.isArray(atlas) : warnings.has(terrain));
    const invalid = invalidAtlas || (blocks?.stonecutter_block && blocks?.['minecraft:stonecutter_block']) ||
      (faces !== undefined && !((faces && typeof faces === 'object' && !Array.isArray(faces)) || typeof faces === 'string'));
    function reserved(path: string) {
      return bound.has(path) || source?.has(path.slice(0, -4)) ||
        Object.hasOwn(getActiveMappings().bedrock_to_java, path) || Object.hasOwn(getFallbackMappings().bedrock_to_java, path);
    }
    // Resolve before PBR and flipbooks, including an alias selected with an
    // otherwise inactive filename. Never use an inactive default as fallback.
    function bindFace(block: string, role: string, canonical: string, key: string, value: unknown, errorFile?: string, strip = false) {
      const path = readPath(Array.isArray(value) && value.length === 1 ? value[0] : value);
      const label = block === 'stonecutter' ? 'stonecutter workstation' : block;
      held.set(canonical, 'Inactive or unresolved Bedrock ' + label + (block === 'item' ? ': ' : ' face: ') + role);
      if (!path || atlasFile(path) !== atlasFile(canonical) || !material(path.slice(0, -4))) {
        if (errorFile) warn(errorFile, 'Missing or ambiguous ' + block + ' ' + role + ' material. No substitute chosen');
        return;
      }
      if (block === 'piston' || block === 'fletching_table' || (block === 'stonecutter' && key !== 'stonecutter2_saw')) explicitTimingOnly.add(canonical);
      const prior = bound.get(path);
      // A shared image may drive several independent Java faces.
      if (prior?.face) {
        (prior.peers ??= []).push({ canonical, tile: key });
        return;
      }
      if (prior || (!faceFiles.has(path) && path !== canonical && reserved(path))) {
        warn(path, 'Shared ' + block + ' alias. Kept the independent material instead of assigning it to one face');
        return;
      }
      bound.set(path, { canonical, tile: key, index: 0, face: true, strip });
    }
    for (const role of ['top', 'bottom', 'side', 'other_side']) {
      held.set('textures/blocks/stonecutter_' + role + '.png', src
        ? 'Legacy Bedrock stonecutter cube has no separate Java block' : 'Unverified Bedrock stonecutter layout');
    }
    for (const [role, sides] of Object.entries({ top: ['up'], bottom: ['down'], side: ['north', 'south'], saw: ['west', 'east'] })) {
      const vanilla = 'stonecutter2_' + role;
      const stem = 'textures/blocks/' + vanilla;
      const canonical = stem + '.png';
      if (!src) {
        if (material(stem)) warnings.set(canonical, 'Unverified Bedrock stonecutter layout. Check the workstation references');
        continue;
      }
      const keys = sides.map(side => faceKey(faces, side, vanilla));
      const key = keys[0];
      const valid = !invalid && typeof key === 'string' && key && !isUnsafeObjectKey(key) && keys.every(k => k === key);
      const explicit = valid && atlas && Object.hasOwn(atlas, key);
      const value = explicit ? atlas[key]?.textures : valid && /^stonecutter(2_(top|bottom|side|saw)|_(top|bottom|side|other_side))$/.test(key)
        ? 'textures/blocks/' + key : undefined;
      const errorFile = explicit ? terrain : keys.some(k => k !== vanilla) ? 'blocks.json' : undefined;
      bindFace('stonecutter', role, canonical, valid ? key : vanilla, value, errorFile);
    }
    // The name piston_top is a key, not a standard Bedrock image. Its
    // unbound namesake would otherwise collide with Java's external face.
    const loose = 'textures/blocks/piston_top.png';
    held.set(loose, 'No verified piston face references this Bedrock image');
    for (const [tile, file] of Object.entries(pistonTiles)) {
      const stem = 'textures/blocks/' + file;
      const canonical = stem + '.png';
      if (!src) {
        if (material(stem)) warnings.set(canonical, 'Unverified Bedrock piston layout. Check the terrain references');
        continue;
      }
      const keys = pistonFaceKeys(blocks, tile);
      const key = keys[0];
      const valid = !invalidAtlas && typeof key === 'string' && key && !isUnsafeObjectKey(key) && keys.every(k => k === key);
      const explicit = valid && atlas && Object.hasOwn(atlas, key);
      const value = explicit ? atlas[key]?.textures : valid && key === tile ? stem : undefined;
      const changedKey = keys.some(k => k !== tile);
      const errorFile = explicit ? terrain : changedKey || (!valid && material(stem)) ? 'blocks.json' : undefined;
      bindFace('piston', file, canonical, typeof key === 'string' ? key : tile, value, errorFile);
      if (!valid) for (const other of keys) holdPistonAlias(other);
      if (Array.isArray(value) && value.length !== 1) holdPistonAlias(key);
    }
    function holdPistonAlias(key: unknown) {
      if (typeof key !== 'string' || !atlas || !Object.hasOwn(atlas, key)) return;
      const refs = atlas[key]?.textures;
      for (const ref of Array.isArray(refs) ? refs : [refs]) {
        const path = readPath(ref);
        if (path?.startsWith('textures/blocks/') && !reserved(path)) {
          held.set(path, 'Separate Bedrock piston override has no verified Java face');
        }
      }
    }
    for (const name of ['pistonArmCollision', 'stickyPistonArmCollision']) {
      const arm = blocks?.[name] ?? blocks?.['minecraft:' + name];
      if (arm?.textures && arm.textures !== 'piston_top') {
        warnings.set('blocks.json', 'Custom piston collision override. No separate Java texture assumed');
        holdPistonAlias(arm.textures);
      }
    }
    // A command block tile has a static atlas image and a separate
    // flipbook. Java uses one sprite, with its animation beside it.
    const books = ['textures/flipbook_textures.json', 'flipbook_textures.json'];
    const invalidBook = books.some(file => warnings.has(file));
    const strips = new Map<string, { path?: string; first: boolean; file: string }[]>();
    for (const file of books) {
      const entries = docs.get(file);
      if (!Array.isArray(entries)) continue;
      for (const e of entries) {
        if (typeof e?.atlas_tile !== 'string') continue;
        const paths = strips.get(e.atlas_tile) ?? [];
        const raw = typeof e.flipbook_texture === 'string'
          ? e.flipbook_texture.trim().replace(/\\/g, '/').replace(/^\.?\//, '').toLowerCase() : '';
        const path = readPath(raw.startsWith('textures/') ? raw : 'textures/' + raw);
        paths.push({ path, first: (e.atlas_index ?? 0) === 0 && (e.atlas_tile_variant ?? 0) === 0, file });
        strips.set(e.atlas_tile, paths);
      }
    }
    // Never publish a losing alias as a separate, unreferenced Java sprite.
    // Another face may claim it later. Bound and standalone materials survive.
    function holdAliases(keys: unknown[], file: string, reason: string) {
      const table = file === terrain ? atlas : itemData;
      for (const key of keys) {
        if (typeof key !== 'string' || isUnsafeObjectKey(key)) continue;
        const values = table?.[key]?.textures;
        const frames = file === terrain ? strips.get(key) : undefined;
        for (const ref of [...(frames ?? []).map(entry => entry.path), ...(Array.isArray(values) ? values : [values])]) {
          const path = readPath(ref);
          if (path && atlasFile(path) === file && !reserved(path)) held.set(path, reason);
        }
      }
    }
    for (const [stem, { key: tile, block, sides }] of named) {
      const canonical = stem + '.png';
      const file = block ? terrain : items;
      const table = block ? atlas : itemData;
      const bare = block && blocks?.[block], scoped = block && blocks?.['minecraft:' + block];
      const keys = sides?.map(s => faceKey((bare ?? scoped)?.textures, s, tile)) ?? [tile];
      if (bare && scoped && sides) keys.push(...sides.map(s => faceKey(scoped.textures, s, tile)));
      const key = keys[0];
      const valid = (block ? !invalidAtlas && !(bare && scoped) && !((block === 'campfire' || block === 'fire') && invalidBook) : validItems) &&
        typeof key === 'string' && key && !isUnsafeObjectKey(key) && keys.every(k => k === key);
      const explicit = valid && table && Object.hasOwn(table, key);
      const entries = valid && block ? strips.get(key) : undefined;
      const fallback = valid && faceSprites.find(s => s.key === key && s.block === block);
      const image = explicit ? table[key]?.textures : fallback ? 'textures/' + fallback.bedrock : undefined;
      const selected = entries ? entries.length === 1 && entries[0].first ? entries[0].path : undefined : image;
      const errorFile = entries ? entries[0].file : explicit ? file : (bare && scoped) || keys.some(k => k !== tile) ? 'blocks.json' : undefined;
      holdAliases(keys, file, 'Unused or ambiguous Bedrock material for ' + tile + '. Original kept outside the Java atlas');
      if (block === 'fire') {
        // A legacy Java filename is not a Bedrock binding. A real atlas or
        // flipbook reference can still claim it through bindFace below.
        const legacy = canonical.replace('/fire_', '/fire_layer_');
        if (material(legacy.slice(0, -4))) {
          held.set(legacy, 'No active Bedrock ' + tile + ' reference to this legacy Java filename');
          if (!src && material(stem)) {
            held.set(canonical, 'Unverified Bedrock fire layout. Neither competing image selected');
            continue;
          }
        }
      }
      if (!src) {
        // A default filename can be kept with a warning. Never activate it in
        // place of an explicit override from an unverified layout.
        const reason = 'Unverified Bedrock atlas binding: ' + tile;
        if (errorFile || !valid) {
          held.set(canonical, reason);
          if (errorFile) warn(errorFile, reason);
          continue;
        }
        if (material(stem)) warn(canonical, reason);
      }
      bindFace(block ?? 'item', tile, canonical, valid ? key : tile, selected, errorFile, !!entries);
    }
    for (const name of commands) {
      const desc = blocks?.[name] ?? blocks?.['minecraft:' + name];
      const textures = desc?.textures;
      for (const [role, sides] of Object.entries(directions)) {
        const stem = 'textures/blocks/' + name + '_' + role;
        const canonical = stem + '.png', still = stem + '_mipmap';
        const tile = getBedrockAtlasTile(stem);
        const keys = sides.map(side => faceKey(textures, side, tile));
        const key = keys[0];
        const valid = src && !invalidAtlas && !invalidBook && !(blocks?.[name] && blocks?.['minecraft:' + name]) &&
          typeof key === 'string' && key && !isUnsafeObjectKey(key) && keys.every(k => k === key);
        const entries = valid ? strips.get(key) : undefined;
        const explicit = valid && atlas && Object.hasOwn(atlas, key);
        const strip = valid ? commandStems.get(key) : undefined;
        const base = explicit ? atlas[key]?.textures : strip && strip + '_mipmap';
        const flat = Array.isArray(base) && base.length === 1 ? base[0] : base;
        const selected = entries?.length === 1 && entries[0].first ? entries[0].path : undefined;
        // A missing or ambiguous explicit strip must never fall back to a dormant file.
        const inherited = !entries && strip && material(strip);
        const choice = entries ? selected : inherited ? strip : flat;
        const chosen = readPath(choice);
        const conflict = 'Unresolved Bedrock command block material or flipbook. No inactive substitute chosen';
        const reason = valid && chosen && material(chosen.slice(0, -4))
          ? 'Java command block has one texture per face. Other source preserved separately' : conflict;
        held.set(still + '.png', reason);
        if (!src) {
          if (material(stem)) warnings.set(canonical, 'Unverified Bedrock command block layout. Check the flipbook');
          continue;
        }
        holdAliases(keys, terrain, reason);
        if (!valid || !chosen || !material(chosen.slice(0, -4))) {
          held.set(canonical, conflict);
          if (keys.some(k => k !== tile)) {
            warn('blocks.json', 'Missing or conflicting ' + name + ' references for ' + sides.join('/') + '. No substitute chosen');
          }
          if (entries) for (const entry of entries) warnings.set(entry.file, conflict);
          else if (explicit) warnings.set(terrain, conflict);
          continue;
        }
        bindFace('command block', role, canonical, key, choice);
        if (!selected && !inherited) {
          explicitTimingOnly.add(canonical);
          warn(chosen, 'Only the static Bedrock command block material is present. Animation not inferred');
        }
      }
    }
    // A Java path alias does not establish a second Bedrock reference. Keep the
    // declared terrain binding, otherwise use only a verified vanilla slot.
    // Overlaying just the definition can activate an alternate base path.
    const unresolved = 'Unverified subpack block/blocks binding. No active terrain reference confirmed';
    for (const [canonical, candidates] of uncertain) {
      const id = singleBlocks.get(canonical);
      const bare = id && blocks?.[id], scoped = id && blocks?.['minecraft:' + id];
      const tile = (bare ?? scoped)?.textures;
      const path = !invalidAtlas && !(bare && scoped) && typeof tile === 'string' && !isUnsafeObjectKey(tile) &&
        readPath(atlas?.[tile]?.textures, 'block');
      // Only a unique, single-image chain entirely supplied by the pack
      // can establish the role here. Never take another role's own image.
      const explicit = path && candidates.has(path) && (path === canonical || !reserved(path)) &&
        ![...uncertain].some(([other, paths]) => other !== canonical && paths.has(path)) ? path : undefined;
      if (explicit) {
        if (explicit !== canonical) bound.set(explicit, { canonical, tile });
        warn(explicit, 'Using the pack’s blocks.json and terrain_texture.json binding. Vanilla layout unverified');
      }
      for (const candidate of candidates) {
        if (candidate === explicit || candidate !== canonical && reserved(candidate)) continue;
        held.set(candidate, explicit ? 'Inactive image. The pack supplies an explicit blocks.json binding'
          : layered && (id === 'stone' || id === 'dirt') ? unresolved
          : 'Unverified atlas binding. Cannot infer the active image or slot from a different Bedrock version');
      }
    }
    const layerPaths = layered && new Set(layered);
    if (layerPaths && (layerPaths.has(terrain) || layerPaths.has('blocks.json'))) {
      for (const key of present) if (key.startsWith('textures/block/')) layerPaths.add(key);
    }
    if (layerPaths) for (const path of layerPaths) {
      if (!/^textures\/blocks?\//.test(path)) continue;
      const alt = path.replace(/^textures\/blocks\//, 'textures/block/').replace(/\.texture_set\.json$/, '.png');
      const canonical = alt.replace(/^textures\/block\//, 'textures/blocks/');
      const stem = canonical.slice(0, -4);
      if (uncertain.has(canonical) || (!material(alt.slice(0, -4)) && !layerPaths.has(alt))) continue;
      if (bound.has(alt)) {
        if (hidden.has(canonical)) held.set(canonical, 'Bedrock atlas selects a different material for this role');
      } else if (src && source?.has(stem) && !invalidAtlas && !hidden.has(canonical)) {
        held.set(alt, 'Inactive path. This Bedrock terrain slot references ' + stem);
      } else if (material(stem) || (!src && material(alt.slice(0, -4)))) {
        held.set(alt, unresolved);
        held.set(canonical, unresolved);
      }
    }
    for (const path of held.keys()) {
      if (bound.has(path)) held.delete(path);
      else hidden.add(path);
    }
  }
  const table = output.get(terrain);
  const add = (key: string, stem: string) => {
    if (table) table[key] = { textures: stem };
    else newTerrain[key] = stem;
  };
  const animated = (key: string) => [...docs.values()].some(book =>
    Array.isArray(book) && book.some(frame => frame?.atlas_tile === key));
  function tileUsed(key: string) {
    return (table && Object.hasOwn(table, key)) || Object.values(blocks ?? {}).some(entry => {
      const refs = entry?.textures;
      return refs === key || (refs && typeof refs === 'object' && Object.values(refs).includes(key));
    }) || animated(key);
  }
  // 1.19 takes its terrain material from the entity sheet. Later samples
  // use planks and share the key with the newly introduced hanging sign.
  const sign = 'textures/entity/mangrove_sign', plank = 'textures/blocks/mangrove_planks';
  const signInput = material(sign) ?? material(plank);
  if (targetId && signInput && (!src?.sign || !dst?.sign || src.sign !== dst.sign)) {
    const key = 'mangrove_sign';
    const names = ['mangrove_standing_sign', 'mangrove_wall_sign'];
    const split = src?.sign === 'entity';
    const stem = split ? sign : plank;
    const role = split ? 'packbridge_mangrove_sign' : key;
    const active = names.filter(id => !blocks?.[id] || blocks[id].textures === key);
    if (!src?.sign || !dst?.sign) {
      warnings.set(signInput, 'Unverified mangrove sign terrain layout. Kept the original materials');
    } else if (warnings.has('blocks.json') || warnings.has(terrain) ||
        (docs.has(terrain) && (!table || Array.isArray(docs.get(terrain)?.texture_data))) ||
        (blocks && names.some(id => Object.hasOwn(blocks, 'minecraft:' + id) ||
          (Object.hasOwn(blocks, id) && typeof blocks[id]?.textures !== 'string')))) {
      warnings.set(signInput, 'Unverified mangrove sign definition. No substitute chosen');
    } else if (table && Object.hasOwn(table, key)) {
      const texture = table[key]?.textures;
      const explicit = readPath(texture, 'entity')?.slice(0, -4);
      if (!explicit || !hasColor(explicit)) warnings.set(terrain, 'Unverified explicit mangrove sign color. Kept the supplied definition');
      else if (split) warnings.set(terrain, 'Explicit mangrove sign tile also applies to the target hanging sign');
    } else if (active.length) {
      if (!hasColor(stem)) {
        warnings.set(signInput, 'Missing mangrove sign terrain color. Target may use a different material');
      } else if (split && (tileUsed(role) || animated(key))) {
        warnings.set(signInput, 'Custom mangrove sign tile conflict. Original definitions retained');
      } else {
        add(role, stem);
        if (split) {
          const doc: Record<string, any> = blocks ?? { format_version: dst.modernBlocks ? '1.21.40' : [1, 1, 0] };
          for (const name of active) doc[name] = { sound: 'wood', ...doc[name], textures: role };
          const bytes = strToU8(JSON.stringify(doc, null, 2));
          if (blocks) changed.set('blocks.json', bytes);
          else newBlocks = bytes;
        }
      }
    }
  }
  const quartzInput = material(quartz + 'top') || material(quartz + 'bottom');
  if (targetId && quartzInput) {
    if (!src || !dst) {
      warnings.set(quartzInput, 'Unverified quartz face layout. Kept the original materials');
    } else if (docs.has(terrain) && (!table || Array.isArray(docs.get(terrain)?.texture_data))) {
      warnings.set(terrain, 'Invalid terrain atlas. Kept quartz faces unchanged');
    } else if (!warnings.has('blocks.json') && !warnings.has(terrain)) {
      for (const role of ['stairs', 'slab'] as const) {
        if (!src[role] || !dst[role] || src[role] === dst[role]) continue;
        const key = role === 'stairs' ? 'stair_quartz_block_bottom' : 'quartz_slab_bottom';
        const name = 'quartz_' + role;
        const block = blocks?.[name];
        if (blocks && (Object.hasOwn(blocks, 'minecraft:' + name) ||
            (Object.hasOwn(blocks, name) && (!block || typeof block !== 'object' || Array.isArray(block))))) {
          warnings.set('blocks.json', 'Unverified quartz block definition. No substitute chosen');
          continue;
        }
        const textures = block?.textures;
        const down = faceKey(textures, 'down', key);
        const faces = ['up', 'down', 'north', 'south', 'east', 'west'];
        if (!faces.some(face => faceKey(textures, face, face === 'down' ? key : '') === key)) {
          if (typeof down !== 'string' || !table || !Object.hasOwn(table, down)) {
            warn('blocks.json', 'Unverified quartz ' + role + ' underside. Kept the supplied definition');
          }
          continue;
        }
        const split = role === 'slab' && dst.slab === 'top';
        if (table && Object.hasOwn(table, key)) {
          if (split) warnings.set(terrain, 'Explicit quartz slab underside also applies to the target double slab. Check its appearance');
          continue;
        }
        const stem = quartz + src[role];
        const file = material(stem);
        if (!file || !hasColor(stem)) {
          warnings.set(file ?? quartzInput, 'Missing source quartz ' + role + ' underside color. Target may use the other face');
          continue;
        }
        if (!split) {
          add(key, stem);
          continue;
        }
        // Redirect the single slab only. The existing key still serves the double slab.
        const separate = 'packbridge_quartz_slab_bottom';
        if (tileUsed(separate)) {
          warnings.set(file, 'Custom quartz tile conflict. Original definitions retained');
          continue;
        }
        add(separate, stem);
        // A sound-only override still uses the standard faces. Preserve an
        // all-face key as all-face, including explicitly shared side bindings.
        const single = { sound: 'stone', ...block };
        if (typeof textures === 'string') single.textures = separate;
        else {
          const defaults = { up: 'quartz_slab_top', side: 'quartz_slab_side', down: key };
          const refs = { ...(textures && Object.hasOwn(textures, '*') ? {} : defaults), ...textures };
          for (const face of [...faces, 'side', '*']) if (refs[face] === key) refs[face] = separate;
          single.textures = refs;
        }
        if (blocks) {
          blocks.quartz_slab = single;
          changed.set('blocks.json', strToU8(JSON.stringify(blocks, null, 2)));
        } else {
          newBlocks = strToU8(JSON.stringify({ format_version: '1.21.40', quartz_slab: single }, null, 2));
        }
      }
    }
  }
  // The same input block can select multiple indices. Retarget the block
  // only after resolving every slot against the original definition.
  if (blockChanges.size) {
    for (const [id, key] of blockChanges) blocks![id].textures = key;
    changed.set('blocks.json', strToU8(JSON.stringify(blocks, null, 2)));
  }
  for (const [file, table] of output) {
    // Only final bindings keep a newer image alive as a custom material.
    for (const entry of Object.values(table)) {
      const refs = Array.isArray(entry?.textures) ? entry.textures : [entry?.textures];
      for (const ref of refs) {
        const path = readPath(ref);
        if (path) custom.add(path);
      }
    }
    const original = docs.get(file)!;
    if (JSON.stringify(table) !== JSON.stringify(original.texture_data)) {
      if (Object.keys(table).length === 0) dropped.add(file);
      else changed.set(file, strToU8(JSON.stringify({ ...original, texture_data: table }, null, 2)));
    }
  }
  for (const file of ['textures/flipbook_textures.json', 'flipbook_textures.json']) {
    const book = docs.get(file);
    if (!Array.isArray(book)) continue;
    const retained = book.filter(frame => !removedTiles.has(frame?.atlas_tile) &&
      !removedIndices.has(frame?.atlas_tile + '/' + (frame?.atlas_index ?? 0)));
    let updated = retained.length !== book.length;
    if (updated) warnings.set(file, 'Animation references a removed atlas key');
    const occupied = input?.unlisted
      ? new Set(retained.map(frame => frame?.atlas_tile + '/' + (frame?.atlas_index ?? 0))) : undefined;
    for (const frame of retained) {
      if (typeof frame?.atlas_tile !== 'string') continue;
      const next = flipbooks.get(frame.atlas_tile + '/' + (frame.atlas_index ?? 0) + '/' + readPath(frame.flipbook_texture));
      if (next) {
        if (occupied?.has(next.key + '/' + (next.index ?? 0))) {
          warnings.set(file, 'Conflicting animation bindings for an unlisted source version. Kept both entries');
          continue;
        }
        frame.atlas_tile = next.key;
        frame.atlas_index = next.index;
        if ('atlas_tile_variant' in frame) frame.atlas_tile_variant = next.index;
        updated = true;
      }
    }
    if (updated && !retained.length) dropped.add(file);
    else if (updated) changed.set(file, strToU8(JSON.stringify(retained, null, 2)));
  }
  return { bound, hidden, held, custom, warnings, warn, explicitTimingOnly, changed, dropped, newItems, newTerrain, newBlocks };
}
