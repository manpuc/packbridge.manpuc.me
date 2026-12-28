import type { ConversionDirection } from './types';
import { javaTextureForFormat } from './java-texture-aliases';
import { blockRenamesInverse, itemRenamesInverse } from './legacy';
import mappings from './mappings.json';

export interface PathRule {
  match: RegExp;
  replace: string;
}

export const JAVA_TO_BEDROCK_RULES: PathRule[] = [
  // Specific structural mappings before generic fallbacks
  { match: /^assets\/minecraft\/textures\/entity\/chest\/normal_double\.png$/, replace: 'textures/entity/chest/double_normal.png' },
  { match: /^assets\/minecraft\/textures\/entity\/decorated_pot\/(.*_pottery_pattern)\.png$/, replace: 'textures/blocks/$1.png' },
  { match: /^assets\/minecraft\/textures\/entity\/signs\/hanging\/(.*)\.png$/, replace: 'textures/entity/$1_hanging_sign.png' },
  { match: /^assets\/minecraft\/textures\/entity\/villager\/(.*)$/, replace: 'textures/entity/villager2/$1' },
  { match: /^assets\/minecraft\/textures\/entity\/zombie_villager\/type\/(.*)\.png$/, replace: 'textures/entity/zombie_villager2/biomes/biome-$1-zombie.png' },
  { match: /^assets\/minecraft\/textures\/entity\/zombie_villager\/profession\/(.*)$/, replace: 'textures/entity/zombie_villager2/professions/$1' },
  { match: /^assets\/minecraft\/textures\/entity\/llama\/decor\/(.*)\.png$/, replace: 'textures/entity/llama/decor/decor_$1.png' },
  { match: /^assets\/minecraft\/textures\/trims\/models\/armor\/(.*)$/, replace: 'textures/trims/$1' },
  { match: /^assets\/minecraft\/textures\/trims\/color_palettes\/(.*)$/, replace: 'textures/trims/color_palettes/$1' },
  { match: /^assets\/minecraft\/textures\/item\/(.*)_bed\.png$/, replace: 'textures/items/bed_$1.png' },
  { match: /^assets\/minecraft\/textures\/item\/(.*)_spawn_egg\.png$/, replace: 'textures/items/spawn_eggs/spawn_egg_$1.png' },
  { match: /^assets\/minecraft\/textures\/block\/icicle_frustum\.png$/, replace: 'textures/blocks/icicle_frustrum.png' },
  { match: /^assets\/minecraft\/textures\/entity\/zombie\/frostbite\.png$/, replace: 'textures/entity/frostbite/frostbite.png' },
  { match: /^assets\/minecraft\/textures\/entity\/zombie\/frostbite_baby\.png$/, replace: 'textures/entity/frostbite/frostbite_baby.png' },
  { match: /^assets\/minecraft\/textures\/entity\/(?:projectiles\/)?arrow\.png$/, replace: 'textures/entity/arrows.png' },
  { match: /^assets\/minecraft\/textures\/entity\/armorstand\/(?:wood|armorstand)\.png$/, replace: 'textures/entity/armor_stand.png' },
  { match: /^assets\/minecraft\/textures\/entity\/chicken\/chicken_temperate\.png$/, replace: 'textures/entity/chicken/chicken.png' },
  { match: /^assets\/minecraft\/textures\/entity\/chicken\/chicken_warm\.png$/, replace: 'textures/entity/chicken/chicken_warm.png' },
  { match: /^assets\/minecraft\/textures\/entity\/chicken\/chicken_cold\.png$/, replace: 'textures/entity/chicken/chicken_cold.png' },
  { match: /^assets\/minecraft\/textures\/entity\/pig\/pig_temperate\.png$/, replace: 'textures/entity/pig/pig_v3.png' },
  { match: /^assets\/minecraft\/textures\/entity\/equipment\/humanoid\/chainmail\.png$/, replace: 'textures/models/armor/chain_1.png' },
  { match: /^assets\/minecraft\/textures\/entity\/equipment\/humanoid_leggings\/chainmail\.png$/, replace: 'textures/models/armor/chain_2.png' },
  { match: /^assets\/minecraft\/textures\/entity\/equipment\/humanoid\/gold\.png$/, replace: 'textures/models/armor/gold_1.png' },
  { match: /^assets\/minecraft\/textures\/entity\/equipment\/humanoid_leggings\/gold\.png$/, replace: 'textures/models/armor/gold_2.png' },
  { match: /^assets\/minecraft\/textures\/entity\/equipment\/humanoid\/(iron|diamond|netherite|copper)\.png$/, replace: 'textures/models/armor/$1_1.png' },
  { match: /^assets\/minecraft\/textures\/entity\/equipment\/humanoid_leggings\/(iron|diamond|netherite|copper)\.png$/, replace: 'textures/models/armor/$1_2.png' },
  { match: /^assets\/minecraft\/textures\/entity\/shield\/shield_base_nopattern\.png$/, replace: 'textures/entity/shield.png' },
  // Generic regex rules as fallback
  { match: /^assets\/minecraft\/textures\/item\/bow\.png$/, replace: 'textures/items/bow_standby.png' },
  { match: /^assets\/minecraft\/textures\/blocks?\/(.*)$/, replace: 'textures/blocks/$1' },
  { match: /^assets\/minecraft\/textures\/items?\/(.*)$/, replace: 'textures/items/$1' },
  { match: /^assets\/minecraft\/textures\/models\/armor\/(.*)_layer_([12])\.png$/, replace: 'textures/models/armor/$1_$2.png' },
  { match: /^assets\/minecraft\/textures\/entity\/(.*)$/, replace: 'textures/entity/$1' },
  { match: /^assets\/minecraft\/textures\/gui\/title\/background\/(panorama_[0-5]|panorama_overlay)\.png$/, replace: 'textures/ui/$1.png' },
  { match: /^assets\/minecraft\/textures\/gui\/(.*)$/, replace: 'textures/ui/$1' },
  { match: /^assets\/minecraft\/textures\/(.*)$/, replace: 'textures/$1' },
  { match: /^assets\/minecraft\/sounds\.json$/i, replace: 'sounds/sound_definitions.json' },
  { match: /^assets\/minecraft\/sounds\/(.*)$/, replace: 'sounds/$1' },
  { match: /^assets\/(minecraft|realms)\/lang\/(?!deprecated\.json$)([^/]+)\.(json|lang)$/i, replace: 'texts/$2.lang' },
  { match: /^assets\/realms\/textures\/(.*)$/, replace: 'textures/gui/realms/$1' },
  { match: /^assets\/minecraft\/texts\/splashes\.txt$/, replace: 'texts/splashes.json' },
  { match: /^pack\.png$/, replace: 'pack_icon.png' },
];

export const BEDROCK_TO_JAVA_RULES: PathRule[] = [
  // Specific structural mappings before generic fallbacks
  { match: /^textures\/entity\/chest\/double_normal\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/chest/normal_double.png' },
  { match: /^textures\/blocks?\/candles\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/block/$1.png' },
  { match: /^textures\/blocks?\/deepslate\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/block/$1.png' },
  { match: /^textures\/blocks?\/huge_fungus\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/block/$1.png' },
  { match: /^textures\/blocks?\/(.*_pottery_pattern)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/decorated_pot/$1.png' },
  { match: /^textures\/entity\/(.*)_hanging_sign\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/signs/hanging/$1.png' },
  { match: /^textures\/entity\/villager2\/biomes\/biome_(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/villager/type/$1.png' },
  { match: /^textures\/entity\/villager2\/professions\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/villager/profession/$1.png' },
  { match: /^textures\/entity\/villager2\/levels\/level_(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/villager/profession_level/$1.png' },
  { match: /^textures\/entity\/villager2\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/villager/$1.png' },
  { match: /^textures\/entity\/zombie_villager2\/biomes\/biome-(.*)-zombie\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/zombie_villager/type/$1.png' },
  { match: /^textures\/entity\/zombie_villager2\/professions\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/zombie_villager/profession/$1.png' },
  { match: /^textures\/entity\/zombie_villager2\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/zombie_villager/$1.png' },
  { match: /^textures\/entity\/horse2\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/horse/$1.png' },
  { match: /^textures\/entity\/llama\/decor\/decor_(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/llama/decor/$1.png' },
  { match: /^textures\/trims\/color_palettes\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/trims/color_palettes/$1.png' },
  { match: /^textures\/trims\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/trims/models/armor/$1.png' },
  { match: /^textures\/items?\/bed_silver\.(png|tga)$/i, replace: 'assets/minecraft/textures/item/light_gray_bed.png' },
  { match: /^textures\/items?\/bed_(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/item/$1_bed.png' },
  { match: /^textures\/items?\/spawn_eggs\/spawn_egg_(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/item/$1_spawn_egg.png' },
  { match: /^textures\/items?\/egg_(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/item/$1_spawn_egg.png' },
  { match: /^textures\/blocks?\/icicle_frustrum\.(png|tga)$/i, replace: 'assets/minecraft/textures/block/icicle_frustum.png' },
  { match: /^textures\/entity\/frostbite\/frostbite\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/zombie/frostbite.png' },
  { match: /^textures\/entity\/frostbite\/frostbite_baby\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/zombie/frostbite_baby.png' },
  { match: /^textures\/entity\/arrows\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/projectiles/arrow.png' },
  { match: /^textures\/entity\/armor_stand\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/armorstand/wood.png' },
  { match: /^textures\/entity\/chicken\/chicken\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/chicken/chicken_temperate.png' },
  { match: /^textures\/entity\/chicken\/chicken_warm\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/chicken/chicken_warm.png' },
  { match: /^textures\/entity\/chicken\/chicken_cold\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/chicken/chicken_cold.png' },
  { match: /^textures\/entity\/pig\/pig_v3\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/pig/pig_temperate.png' },
  { match: /^textures\/models\/armor\/chain_1\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/equipment/humanoid/chainmail.png' },
  { match: /^textures\/models\/armor\/chain_2\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/equipment/humanoid_leggings/chainmail.png' },
  { match: /^textures\/models\/armor\/gold_1\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/equipment/humanoid/gold.png' },
  { match: /^textures\/models\/armor\/gold_2\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/equipment/humanoid_leggings/gold.png' },
  { match: /^textures\/models\/armor\/(iron|diamond|netherite|copper)_1\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/equipment/humanoid/$1.png' },
  { match: /^textures\/models\/armor\/(iron|diamond|netherite|copper)_2\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/equipment/humanoid_leggings/$1.png' },
  { match: /^textures\/entity\/shield\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/shield/shield_base_nopattern.png' },
  // Generic regex rules as fallback
  { match: /^textures\/blocks?\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/block/$1.png' },
  { match: /^textures\/items?\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/item/$1.png' },
  { match: /^textures\/models\/armor\/chain_(layer_)?([12])\.(png|tga)$/i, replace: 'assets/minecraft/textures/models/armor/chainmail_layer_$2.png' },
  { match: /^textures\/models\/armor\/(.*)_(layer_)?([12])\.(png|tga)$/i, replace: 'assets/minecraft/textures/models/armor/$1_layer_$3.png' },
  { match: /^textures\/entity\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/entity/$1.png' },
  { match: /^textures\/gui\/realms\/(.*)\.(png|tga)$/i, replace: 'assets/realms/textures/$1.png' },
  { match: /^textures\/ui\/(panorama_[0-5]|panorama_overlay)\.(png|tga)$/i, replace: 'assets/minecraft/textures/gui/title/background/$1.png' },
  { match: /^textures\/ui\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/gui/$1.png' },
  { match: /^textures\/(.*)\.(png|tga)$/i, replace: 'assets/minecraft/textures/$1.png' },
  { match: /^sounds\/sound_definitions\.json$/i, replace: 'assets/minecraft/sounds.json' },
  { match: /^sounds\/(.*)\.(ogg|fsb|wav|mp3)$/i, replace: 'assets/minecraft/sounds/$1.$2' },
  { match: /^texts\/([^/]+)\.lang$/i, replace: 'assets/minecraft/lang/$1.json' },
  { match: /^(?:texts\/)?splashes\.json$/, replace: 'assets/minecraft/texts/splashes.txt' },
  { match: /^(?:textures\/)?flipbook_textures\.json$/i, replace: 'textures/flipbook_textures.json' },
  { match: /^pack_icon\.(png|tga)$/i, replace: 'pack.png' },
  { match: /^pack\.png$/, replace: 'pack.png' },
];

interface MappingsData {
  java_to_bedrock: Record<string, string>;
  bedrock_to_java: Record<string, string>;
  sounds_java_to_bedrock?: Record<string, string>;
  sounds_bedrock_to_java?: Record<string, string>;
  lang_java_to_bedrock?: Record<string, string>;
  lang_bedrock_to_java?: Record<string, string>;
}

const typedMappings = mappings as MappingsData;
let activeMappings: MappingsData = { java_to_bedrock: {}, bedrock_to_java: {} };
const fallbackMappings: MappingsData = typedMappings; // The global mappings.json as fallback

// Resolve before the nearest table, which can assign armadillo scute to
// the former turtle ID or miss the flower prefix. Emit the modern Java name
// here and let the selected target format choose its revision.
const spritePairs = new Map<string, string>();
function spritePair(je: string, be: string, alias?: string) {
  const java = 'assets/minecraft/textures/' + je + '.png', bedrock = 'textures/' + be + '.png';
  spritePairs.set(java, bedrock);
  spritePairs.set(bedrock, java);
  if (alias) spritePairs.set('assets/minecraft/textures/' + alias + '.png', bedrock);
}
// Stable single-image keys in the sampled Bedrock atlases. A filename
// is not the tile name, and a neighboring Java table may predate the role.
export const namedAtlasSprites = [
  { java: 'item/dragon_breath', bedrock: 'items/dragons_breath', key: 'dragon_breath' },
  { java: 'item/nautilus_shell', bedrock: 'items/nautilus', key: 'nautilus_shell' },
  { java: 'block/fletching_table_top', bedrock: 'blocks/fletcher_table_top', key: 'fletching_table_top', block: 'fletching_table', sides: ['up'] },
  { java: 'block/fletching_table_front', bedrock: 'blocks/fletcher_table_side1', key: 'fletching_table_side1', block: 'fletching_table', sides: ['north', 'south'] },
  { java: 'block/fletching_table_side', bedrock: 'blocks/fletcher_table_side2', key: 'fletching_table_side2', block: 'fletching_table', sides: ['east', 'west'] },
  { java: 'block/campfire_fire', bedrock: 'blocks/campfire', key: 'campfire_fire', block: 'campfire', sides: ['up'] },
];
for (const { java, bedrock } of namedAtlasSprites) spritePair(java, bedrock);
spritePair('item/turtle_scute', 'items/turtle_shell_piece', 'item/scute');
spritePair('item/armadillo_scute', 'items/armadillo_scute');
spritePair('block/cornflower', 'blocks/flower_cornflower');
spritePair('block/lily_of_the_valley', 'blocks/flower_lily_of_the_valley');
for (const face of ['top', 'side']) {
  const java = 'block/creaking_heart' + (face === 'top' ? '_top' : '');
  const bedrock = 'blocks/creaking_heart_' + face;
  spritePair(java, bedrock + '_inactive');
  spritePair(java + '_awake', bedrock + '_active', java + '_active');
  spritePair(java + '_dormant', bedrock + '_dormant');
}

// Java's item display_context and the Bedrock spear mesh select separate
// images. Both editions also index dried ghasts from opposite facing axes.
const displayTextures = new Map<string, { target: string; format: number }>();
function displayPair(je: string, be: string, format: number) {
  const java = 'assets/minecraft/textures/' + je + '.png';
  const bedrock = 'textures/' + be + '.png';
  displayTextures.set(java, { target: bedrock, format });
  displayTextures.set(bedrock, { target: java, format });
}
for (const material of ['wood', 'stone', 'copper', 'iron', 'gold', 'diamond', 'netherite']) {
  const base = 'item/' + material + (material === 'wood' || material === 'gold' ? 'en' : '') + '_spear';
  displayPair(base, 'items/spear/' + material + '_spear', 75);
  displayPair(base + '_in_hand', 'entity/spear/' + material + '_spear', 75);
}
// These particles are selected by Java block models, not the particle atlas.
// Bedrock registers the same role in terrain_texture under textures/particle.
export const blockParticleTiles = new Set(['straw_bed_particle', 'shelf_mushroom_particle']);
for (const id of blockParticleTiles) displayPair('block/' + id, 'particle/' + id, 97);

export function bedrockBlockParticle(path: string) {
  const key = /^textures\/particle\/([^/]+)\.png$/i.exec(path)?.[1].toLowerCase();
  return key && blockParticleTiles.has(key) ? key : undefined;
}

export function unboundBlockParticle(path: string) {
  const match = /^(?:assets\/minecraft\/textures\/particle|textures\/blocks)\/([^/]+)\.(?:png|tga)$/i.exec(path);
  return !!match && blockParticleTiles.has(match[1].toLowerCase());
}

export const driedGhastTiles: Record<string, string[]> = {};
for (const [face, side] of Object.entries({
  north: 'front', south: 'back', west: 'left', east: 'right', top: 'top', bottom: 'bottom', tentacles: 'tentacles',
})) {
  driedGhastTiles['dried_ghast_' + side] = [0, 1, 2, 3].map(i => {
    const be = 'blocks/dried_ghast_state_' + (i + 1) + '_' + side;
    displayPair('block/dried_ghast_hydration_' + i + '_' + face, be, 63);
    return 'textures/' + be;
  });
}

export function displayTextureFormat(path: string) {
  return displayTextures.get(path.toLowerCase().replace(/\.tga$/, '.png'))?.format;
}

const mappingModules = import.meta.glob<{ default: MappingsData }>('./mappings/*.json');

function parseSemver(v: string): [number, number, number] {
  const parts = v.split('.').map(n => parseInt(n, 10) || 0);
  if (parts[0] >= 26) {
    return [1, parts[0], (parts[1] || 0) * 10 + (parts[2] || 0)];
  }
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function versionDistance(a: [number, number, number], b: [number, number, number]): number {
  return Math.abs(a[0] - b[0]) * 1000000 + Math.abs(a[1] - b[1]) * 1000 + Math.abs(a[2] - b[2]);
}

function isPre113Semver(v: [number, number, number]): boolean {
  return v[0] === 1 && v[1] < 13;
}

function resolveBestMappingLoader(javaVersionId: string, bedrockVersionId: string, direction?: ConversionDirection) {
  const exactKey = `./mappings/${javaVersionId}_to_${bedrockVersionId}.json`;
  if (Object.hasOwn(mappingModules, exactKey)) {
    return mappingModules[exactKey];
  }

  const targetJ = parseSemver(javaVersionId);
  const targetB = parseSemver(bedrockVersionId);
  let bestKey: string | null = null;
  let bestScore = Infinity;

  for (const key of Object.keys(mappingModules)) {
    const m = key.match(/^\.\/mappings\/([^/]+)_to_([^/]+)\.json$/);
    if (!m) continue;
    const candJ = parseSemver(m[1]);
    const candB = parseSemver(m[2]);
    const dj = versionDistance(targetJ, candJ);
    const db = versionDistance(targetB, candB);
    let score: number;
    if (direction === 'bedrock-to-java' || direction === 'java-to-java') {
      const epochPenalty = isPre113Semver(targetJ) !== isPre113Semver(candJ) ? 1e9 : 0;
      score = epochPenalty + dj * 10 + db;
    } else if (direction === 'java-to-bedrock') {
      score = db * 10 + dj;
    } else {
      score = dj + db;
    }
    if (score < bestScore) {
      bestScore = score;
      bestKey = key;
    }
  }

  return bestKey ? mappingModules[bestKey] : null;
}

let legacyJavaMappings: MappingsData | null = null;

export async function loadLegacyJavaMappings(): Promise<MappingsData | null> {
  if (legacyJavaMappings) return legacyJavaMappings;
  const loader = mappingModules['./mappings/1.12.2_to_1.12.0.json'];
  if (!loader) return null;
  try {
    const mod = await loader();
    legacyJavaMappings = mod.default;
    return legacyJavaMappings;
  } catch {
    return null;
  }
}

export function getLegacyJavaMappings(): MappingsData | null {
  return legacyJavaMappings;
}

export function getActiveMappings(): MappingsData {
  return activeMappings;
}

export function getFallbackMappings(): MappingsData {
  return fallbackMappings;
}

export async function loadMappings(javaVersionId?: string, bedrockVersionId?: string, direction?: ConversionDirection) {
  if (!javaVersionId || !bedrockVersionId) {
    activeMappings = fallbackMappings;
    return;
  }

  try {
    const loader = resolveBestMappingLoader(javaVersionId, bedrockVersionId, direction);
    if (loader) {
      const mapModule = await loader();
      activeMappings = mapModule.default;
      return;
    }
  } catch (e) {
    console.warn(`Could not load specific mapping for ${javaVersionId} <-> ${bedrockVersionId}. Falling back to default mappings.`);
  }
  activeMappings = fallbackMappings;
}

export function getTargetContext(path: string, direction: ConversionDirection): string | null {
  if (direction === 'java-to-java' || direction === 'bedrock-to-bedrock') {
    return path;
  }

  if (direction === 'java-to-bedrock') {
    if (path.endsWith('.mcmeta')) {
      const baseMapped = getTargetContext(path.slice(0, -7), 'java-to-bedrock');
      return baseMapped ? `${baseMapped}.mcmeta` : null;
    }
    const role = spritePairs.get(path);
    if (role && path.startsWith('assets/')) return role;
    // Active version mapping uses full Java path ('assets/minecraft/...')
    if (Object.hasOwn(activeMappings.java_to_bedrock, path)) {
      return activeMappings.java_to_bedrock[path];
    }
    // Fallback mapping uses normalized path ('assets/...')
    const lookupPath = path.replace(/^assets\/minecraft\//, 'assets/');
    if (Object.hasOwn(fallbackMappings.java_to_bedrock, lookupPath)) {
      return fallbackMappings.java_to_bedrock[lookupPath];
    }
    const display = displayTextures.get(path);
    if (display && path.startsWith('assets/')) return display.target;
    // Resolve newly renamed Java assets through existing, reviewed table keys.
    const earlierPath = javaTextureForFormat(path, 0);
    if (earlierPath !== path) {
      if (Object.hasOwn(activeMappings.java_to_bedrock, earlierPath)) return activeMappings.java_to_bedrock[earlierPath];
      const aliasKey = earlierPath.replace(/^assets\/minecraft\//, 'assets/');
      if (Object.hasOwn(fallbackMappings.java_to_bedrock, aliasKey)) return fallbackMappings.java_to_bedrock[aliasKey];
    }
    // Legacy-normalized paths (e.g. item/bow.png -> items/bow_standby.png) may match legacy activeMappings
    const renamedMatch = path.match(/^assets\/minecraft\/textures\/(block|item)\/(.+)\.png$/);
    if (renamedMatch) {
      const [, kind, name] = renamedMatch;
      const legacyName = kind === 'block' ? blockRenamesInverse[name] : itemRenamesInverse[name];
      if (legacyName) {
        const legacyKey = `assets/minecraft/textures/${kind}s/${legacyName}.png`;
        if (Object.hasOwn(activeMappings.java_to_bedrock, legacyKey)) {
          return activeMappings.java_to_bedrock[legacyKey];
        }
      }
    }
  } else if (direction === 'bedrock-to-java') {
    const normalizedLookup = path.toLowerCase().replace(/\.tga$/i, '.png');
    const role = spritePairs.get(normalizedLookup);
    if (role && normalizedLookup.startsWith('textures/')) return role;
    // Active version mapping returns full Java path ('assets/minecraft/...')
    if (activeMappings !== fallbackMappings && Object.hasOwn(activeMappings.bedrock_to_java, path)) {
      return activeMappings.bedrock_to_java[path];
    }
    if (activeMappings !== fallbackMappings && normalizedLookup !== path && Object.hasOwn(activeMappings.bedrock_to_java, normalizedLookup)) {
      return activeMappings.bedrock_to_java[normalizedLookup];
    }
    // Fallback mapping returns 'assets/textures/...' (needs 'assets/minecraft/')
    if (Object.hasOwn(fallbackMappings.bedrock_to_java, path)) {
      const match = fallbackMappings.bedrock_to_java[path];
      return match.startsWith('assets/minecraft/') ? match : match.replace(/^assets\//, 'assets/minecraft/');
    }
    if (normalizedLookup !== path && Object.hasOwn(fallbackMappings.bedrock_to_java, normalizedLookup)) {
      const match = fallbackMappings.bedrock_to_java[normalizedLookup];
      return match.startsWith('assets/minecraft/') ? match : match.replace(/^assets\//, 'assets/minecraft/');
    }
    const display = displayTextures.get(normalizedLookup);
    if (display && normalizedLookup.startsWith('textures/')) return display.target;
  }

  // 2. Fallback to regex rules for patterns
  const rules = direction === 'java-to-bedrock' ? JAVA_TO_BEDROCK_RULES : BEDROCK_TO_JAVA_RULES;

  for (const rule of rules) {
    if (rule.match.test(path)) {
      return path.replace(rule.match, rule.replace);
    }
  }

  return null;
}
