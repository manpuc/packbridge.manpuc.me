import { convertBabyDrownedTexture, convertFrostbiteTexture } from './drowned-textures';
import type { JavaVersion } from '../versions';
import { convertMountLayers, type TextureConversion } from './vanilla-entity-textures';
import { type DecodedRgbaImage, decodeImageToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS } from './image';

// Only samples with a pinned release and a resolved renderer are eligible.
// The Java and Bedrock folder/layout transitions are independent.
export const bedrockMobReleases = ['1.20.0', '1.20.50', '1.20.80', '1.21.0', '1.21.50', '1.26.50', '1.26.60', '1.26.70'];

// Only for roles checked against both the release samples and the five
// historical indices. Do not opt other models into the legacy layouts.
export function hasIndexedBedrockSheet(id: string | undefined) {
  return !!id && (bedrockMobReleases.includes(id) || ['1.12.0', '1.14.0', '1.16.0', '1.18.0', '1.19.0'].includes(id));
}

export function mobVersions(java: JavaVersion | null | undefined, bedrock: string | undefined) {
  if (!java || !bedrock) return;
  // The seven horse2 coats use the same saddle nets in v2 and v3.
  // Do not opt these samples into other models or infer a patch range.
  const horseV2 = bedrock === '1.12.0' || bedrock === '1.14.0' || bedrock === '1.16.0';
  const horseOnly = (horseV2 || bedrock === '1.18.0' || bedrock === '1.19.0') && java.packFormat >= 55 && java.packFormat <= 104;
  if (!horseOnly && !bedrockMobReleases.includes(bedrock)) return;
  return {
    java, bedrock, horseOnly, horseV2,
    folders: java.packFormat >= 84,
    babies: bedrock.startsWith('1.26.'),
    since114: java.packFormat >= 5 || java.id === '1.14.0',
    since110: java.packFormat >= 3 || java.id === '1.10.0',
  };
}

export type MobVersions = NonNullable<ReturnType<typeof mobVersions>>;
export type Material = 'tame-cat' | 'worn-strider' | 'tack' | 'saddled-pig' | 'glow' | 'magma' | 'muzzle' | 'charge' | 'phantom' | 'tga' | 'lamb' | 'eyes' | 'collar' | 'dragon' | 'baby-drowned' | 'frostbite' | 'horse-leather';

export function visitMobSheets({ java, bedrock, folders, babies, since114, since110 }: MobVersions, toBedrock: boolean, add: (
  role: string, je: string | undefined, be: string | undefined, width: number, height: number,
  material?: Material, old?: string, blocked?: string,
) => void) {
  const format = java.packFormat;
  const hasRenderers = bedrock !== '1.20.0' && bedrock !== '1.20.50';
  const since116 = format >= 6 || java.id === '1.16.0';
  const current = java.id === '26.4.0' && (bedrock === '1.26.60' || bedrock === '1.26.70');

  // Generic paths are still valid for custom models and for the same role
  // on both editions. Gate only named vanilla slots absent on the other end.
  const unpaired = (model: string, hasJava: boolean, hasBedrock: boolean, je: string, be = je, w = 64, h = w) => {
    if (hasJava !== hasBedrock) add(model, hasJava ? je : undefined, hasBedrock ? be : undefined, w, h);
  };
  const child = (model: string, je: string, be = je, side = 64) =>
    unpaired(model, folders, babies, je + '_baby', be + '_baby', side);

  if (format < 3) {
    add('evoker', undefined, 'illager/evoker', 64, 64);
    add('vindicator', undefined, 'vindicator', 64, 64);
  }
  if (!since110) {
    add('stray', undefined, 'skeleton/stray', 64, 32);
    add('stray', undefined, 'skeleton/stray_overlay', 64, 32);
  }
  if (format < 4 && java.id !== '1.12.2') {
    for (const color of ['blue', 'green', 'grey', 'red_blue', 'yellow_blue']) {
      add('parrot', undefined, 'parrot/parrot_' + color, 32, 32);
    }
  }
  if (format < 4) {
    add('drowned', undefined, 'zombie/drowned', 64, 64);
    for (const kind of ['cod', 'salmon', 'pufferfish']) add(kind, undefined, 'fish/' + kind, 32, 32);
    for (const size of ['a', 'b']) {
      const stem = 'fish/tropical_' + size;
      add('tropical_fish', undefined, stem, 32, 32);
      for (let i = 1; i <= 6; i++) add('tropical_fish', undefined, stem + '_pattern_' + i, 32, 32);
    }
  }
  if (!since114) {
    add('ravager', undefined, 'illager/ravager', 128, 128);
    add('pillager', undefined, 'pillager', 64, 64);
    add('panda', undefined, 'panda/panda', 64, 64);
  }
  for (const state of ['', '_angry', '_nectar', '_angry_nectar']) {
    const stem = 'bee/bee' + state;
    if (format < 5) add('bee', undefined, stem, 64, 64);
    child('bee', stem, stem, 32);
  }
  if (format < 5 && hasRenderers) {
    for (const state of ['low', 'medium', 'high']) add('iron_golem', undefined, 'iron_golem/cracked_' + state, 128, 128);
  }
  if (!since116) {
    add('hoglin', undefined, 'hoglin/hoglin', 128, 64);
    add('zoglin', undefined, 'zoglin/zoglin', 128, 64);
    add('piglin', undefined, 'piglin/piglin', 64, 64);
    add('strider', undefined, 'strider/strider_saddled', 64, 128);
    add('strider', undefined, 'strider/strider_suffocated_saddled', 64, 128);
  }
  if (format < 6) add('piglin_brute', undefined, 'piglin/piglin_brute', 64, 64);
  if (format < 7) add('goat', undefined, 'goat/goat', 64, 64);
  for (const color of ['blue', 'cyan', 'gold', 'lucy', 'wild']) {
    const stem = 'axolotl/axolotl_' + color;
    if (format < 7) add('axolotl', undefined, stem, 64, 64);
    child('axolotl', stem, stem, 32);
  }
  if (format < 9) {
    add('allay', undefined, 'allay/allay', 32, 32);
    add('tadpole', undefined, 'tadpole/tadpole', 16, 16);
    for (const layer of ['', '_bioluminescent_layer', '_heart', '_pulsating_spots_1', '_pulsating_spots_2']) {
      add('warden', undefined, 'warden/warden' + layer, 128, 128);
    }
  }
  if (format < 12) add('camel', undefined, 'camel/camel', 128, 128);
  if (format < 13) add('sniffer', undefined, 'sniffer/sniffer', 192, 192);
  const trials = !bedrock.startsWith('1.20.');
  unpaired('bogged', format >= 32, trials, 'skeleton/bogged', 'skeleton/bogged', 64, 32);
  unpaired('bogged', format >= 32, trials, 'skeleton/bogged_overlay', 'skeleton/bogged_clothes', 64, 32);
  for (const suffix of ['', '_eyes', '_wind']) {
    const path = 'breeze/breeze' + suffix;
    unpaired('breeze', format >= (suffix === '_eyes' ? 32 : 22), trials, path, path, suffix === '_wind' ? 128 : 32);
  }
  for (const layer of ['', '_eyes']) {
    unpaired('creaking', format >= 42, babies || bedrock === '1.21.50', 'creaking/creaking' + layer);
    unpaired('copper_golem', format >= 69, babies, 'copper_golem/copper_golem' + layer);
  }
  unpaired('happy_ghast', format >= 63, babies, 'ghast/happy_ghast', 'happy_ghast/happy_ghast', 128);
  unpaired('happy_ghast', format >= 63, babies, 'ghast/happy_ghast_ropes', 'happy_ghast/happy_ghast_ropes', 128);
  unpaired('camel_husk', format >= 75, babies, 'camel/camel_husk', 'camel_husk/camel_husk', 128);
  unpaired('parched', format >= 75, babies, 'skeleton/parched', 'parched/parched');
  for (const type of ['nautilus', 'nautilus_baby', 'zombie_nautilus', 'zombie_nautilus_coral']) {
    const path = 'nautilus/' + type;
    unpaired('nautilus', format >= 75, babies, path, path, type === 'nautilus_baby' ? 64 : 128);
  }
  for (const layer of ['inner', 'outer']) {
    const path = 'sulfur_cube/sulfur_cube_' + layer;
    unpaired('sulfur_cube', format >= 88, babies, path, path, 128);
    unpaired('sulfur_cube', format >= 88, babies, path + '_small');
  }
  for (const suffix of ['', '_baby']) {
    unpaired('frostbite', format >= 104, bedrock === '1.26.70', 'zombie/frostbite' + suffix, 'frostbite/frostbite' + suffix);
  }
  if (format === 104 && bedrock === '1.26.70') {
    add('frostbite', 'zombie/frostbite', 'frostbite/frostbite', 64, 64, 'frostbite');
  }
  for (const kind of ['armadillo', 'camel', 'dolphin', 'goat', 'hoglin', 'panda', 'piglin', 'zombie']) {
    child(kind, kind + '/' + kind);
  }
  child('husk', 'zombie/husk');
  child('zoglin', 'hoglin/zoglin', 'zoglin/zoglin');
  for (const kind of ['horse_black', 'horse_brown', 'horse_chestnut', 'horse_creamy', 'horse_darkbrown',
    'horse_gray', 'horse_white', 'horse_skeleton', 'horse_zombie', 'mule', 'donkey']) {
    child('mount', 'horse/' + kind, 'horse2/' + kind);
    if (format >= 55) {
      const species = kind === 'horse_zombie' ? 'zombie_horse' : kind === 'horse_skeleton' ? 'skeleton_horse'
        : kind.startsWith('horse_') ? 'horse' : kind;
      add(species, 'horse/' + kind, 'horse2/' + kind, 64, 64, 'tack', 'horse/' + kind);
    }
  }
  if (format >= 55) add('camel', 'camel/camel', 'camel/camel', 128, 128, 'tack');
  if (format >= 75 && babies) add('camel_husk', 'camel/camel_husk', 'camel_husk/camel_husk', 128, 128, 'tack');
  for (const path of ['squid/squid', 'strider/strider', 'strider/strider_cold', 'cat/ocelot']) {
    child(path === 'cat/ocelot' ? 'ocelot' : path.split('/')[0], path, path, 32);
  }
  unpaired('sniffer', folders, babies, 'sniffer/snifflet', 'sniffer/snifflet', 128);

  // The legacy loose saddle has no matching renderer. Newer pigs use
  // saddle_v2, older ones have a separate fully saddled skin. Preserve the
  // dedicated accounting of the original 26.4 / 1.26.70 guard.
  if (!(current && bedrock === '1.26.70')) {
    add('saddle', undefined, 'saddle', 64, 32, undefined, undefined, 'Legacy shared saddle is not a camel husk equipment layer');
  }
  if (format >= 75 && !babies) add('camel_husk', 'equipment/camel_husk_saddle/saddle', undefined, 128, 128);
  if (hasRenderers) {
    add('wither', 'wither/wither_armor', 'wither_boss/wither_armor_white', 64, 64);
    add('wither', undefined, 'wither_boss/wither_armor_blue', 64, 32);
    add('iron_golem', undefined, 'iron_golem/cracked_none', 16, 16);
  }
  add('warden', undefined, 'warden/warden_tendrils', 128, 128);
  if (babies) {
    add('copper_golem', undefined, 'copper_golem/copper_golem_flower', 64, 64);
    add('sulfur_cube', undefined, 'sulfur_cube/sulfur_cube_tnt', 128, 128);
  }
  for (const horse of ['horse/', 'horse2/']) {
    add('mount', undefined, horse + 'horse_markings_none', 16, 16);
    add('mount', undefined, horse + 'armor/horse_armor_none', 16, 16);
  }
  add('llama', undefined, 'llama/decor/decor_none', 16, 16);
  for (const id of ['villager', 'zombie_villager']) add(id, undefined, id + '2/professions/unskilled', 64, 64);

  // Giant uses the regular zombie image, which retains its own mapping.
  if (format >= 4 || java.id === '1.12.2') {
    add('illusioner', format >= 4 ? 'illager/illusioner' : 'illager/illusionist', undefined, 64, 64);
  }
  add('agent', undefined, 'agent', 32, 32);
  for (const group of ['', 'scientist_', 'agriculture_', 'apiary_', 'teacher_', 'construction_', 'businessmobs_', 'everydaybusiness_', 'kiosk_']) {
    const count = !group || group === 'scientist_' || group === 'agriculture_' ? 10 : 5;
    for (let i = 1; i <= count; i++) add('npc', undefined, 'npc/npc_' + group + i, 64, 64);
  }

  // Java split regional livestock in 1.21.5, then changed the token order
  // in 26.1. The Bedrock transition uses a different controller and paths.
  const regional = format >= 55;
  const muzzle = regional !== babies && regional === toBedrock ? 'muzzle' : undefined;
  const mixedCow = regional === babies || muzzle ? undefined : 'The flat cow skin has no separate muzzle faces';
  for (const climate of ['temperate', 'cold', 'warm']) {
    const basic = climate === 'temperate';
    const skin = (kind: string) => folders ? kind + '/' + kind + '_' + climate
      : regional ? kind + '/' + climate + '_' + kind
      : basic ? kind === 'chicken' ? kind : kind + '/' + kind : undefined;
    add('chicken', skin('chicken'), babies ? 'chicken/chicken' + (basic ? '' : '_' + climate)
      : basic ? 'chicken' : undefined, 64, 32, undefined, babies && basic ? 'chicken' : undefined);
    if (!current || !basic) {
      add('cow', skin('cow'), babies ? 'cow/cow_' + (basic ? 'v2' : climate) : basic ? 'cow/cow' : undefined,
        64, babies ? 64 : 32, basic ? muzzle : undefined, babies && basic ? 'cow/cow' : undefined, basic ? mixedCow : undefined);
    }
    add('pig', skin('pig'), babies ? 'pig/pig_' + (basic ? 'v3' : climate) : basic ? 'pig/pig' : undefined,
      64, babies ? 64 : 32, undefined, babies && basic ? 'pig/pig' : undefined);
    for (const [mob, size] of [['cow', 64], ['chicken', 16], ['pig', 32]] as const) {
      const child = mob + '/' + mob + '_' + climate + '_baby';
      add(mob, folders ? child : undefined, babies ? child : undefined, size, size);
    }
  }
  for (const color of ['red', 'brown']) {
    const old = color === 'red' ? 'cow/mooshroom' : 'cow/brown_mooshroom';
    const stem = 'cow/mooshroom_' + color;
    if (!current) add('mooshroom', folders ? stem : since114 ? 'cow/' + color + '_mooshroom'
      : color === 'red' ? old : undefined, babies ? old + '_v2' : old, 64, babies ? 64 : 32,
      muzzle, babies ? old : undefined, mixedCow);
    const child = stem + '_baby';
    add('mooshroom', folders ? child : undefined, babies ? child : undefined, 64, 64);
  }
  for (const coat of ['black', 'brown', 'gold', 'salt', 'toast', 'white', 'white_splotched']) {
    const stem = 'rabbit/rabbit_' + coat;
    const old = 'rabbit/' + (coat === 'black' ? 'blackrabbit' : coat);
    add('rabbit', folders ? stem : 'rabbit/' + coat, babies ? stem : old, 64, babies ? 64 : 32,
      undefined, babies ? old : undefined, folders === babies ? undefined : 'Rabbit models use different head, ear and body UVs');
    add('rabbit', folders ? stem + '_baby' : undefined, babies ? stem + '_baby' : undefined, 32, 32);
  }
  for (const name of ['vex', 'vex_charging']) {
    add('vex', format >= 3 ? 'illager/' + name : undefined, 'vex/' + name, 32, 32,
      undefined, undefined, format < 12 ? 'The older Vex model uses a different body and arm layout' : undefined);
  }
  // Single-sheet renderers. The Java folder migration did not change
  // the active Bedrock texture ID. Watch 1.16.0, which still uses format 5.
  for (const [name, height] of [['endermite', 32], ['silverfish', 32], ['witch', 128], ['guardian', 64]] as const) {
    add(name, folders ? name + '/' + name : name, name, 64, height);
  }
  add('guardian', folders ? 'guardian/guardian_elder' : 'guardian_elder', 'guardian_elder', 64, 64);
  add('dolphin', folders ? 'dolphin/dolphin' : format >= 4 ? 'dolphin' : undefined, 'dolphin', 64, 64);
  add('armadillo', folders ? 'armadillo/armadillo' : format >= 32 ? 'armadillo' : undefined,
    hasRenderers ? 'armadillo' : undefined, 64, 64);
  add('squid', format >= 7 ? 'squid/squid' : 'squid', 'squid', 64, 32);
  add('strider', since116 ? 'strider/strider' : undefined, 'strider/strider', 64, 128, since116 ? 'worn-strider' : undefined);
  add('strider', since116 ? 'strider/strider_cold' : undefined, 'strider/strider_suffocated', 64, 128, since116 ? 'worn-strider' : undefined);
  for (const variant of ['cold', 'temperate', 'warm']) {
    const frog = 'frog/' + variant + '_frog';
    add('frog', folders ? 'frog/frog_' + variant : format >= 9 ? frog : undefined, frog, 48, 48);
  }
  for (const state of ['exposed', 'weathered', 'oxidized']) {
    for (const layer of ['copper_golem', 'copper_golem_eyes']) {
      const target = 'copper_golem/' + layer + '_' + state;
      add('copper_golem', folders ? target : format >= 69 ? 'copper_golem/' + state + '_' + layer : undefined,
        babies ? target : undefined, 64, 64);
    }
  }
  for (const color of ['white', 'brown', 'gray', 'creamy']) {
    const name = 'llama/llama_' + color;
    child('llama', name);
    add('llama', format < 3 ? undefined : folders || format < 4 ? name : 'llama/' + color, name, 128, 64);
  }
  // Preserve the existing explicit-mapping checks on the reference pair.
  if (!current) {
    add('blaze', folders ? 'blaze/blaze' : 'blaze', 'blaze', 64, 32, 'glow');
    add('turtle', folders ? 'turtle/turtle' : format >= 4 ? 'turtle/big_sea_turtle' : undefined, 'sea_turtle', 128, 64);
    add('turtle', folders ? 'turtle/turtle_baby' : undefined, babies ? 'turtle/sea_turtle_baby' : undefined, 16, 16);
    add('piglin', since116 ? 'piglin/zombified_piglin' : 'zombie_pigman', 'piglin/zombie_piglin', 64, 64,
      undefined, 'pig/pigzombie', since116 ? undefined : 'Legacy zombie pigmen and zombified piglins have different head and limb UVs');
    add('piglin', folders ? 'piglin/zombified_piglin_baby' : undefined,
      babies ? 'piglin/zombie_piglin_baby' : undefined, 64, 64);
    if (bedrock !== '1.20.50') {
      const side = hasRenderers ? 32 : 64;
      add('bat', folders ? 'bat/bat' : 'bat', hasRenderers ? 'bat_v2' : 'bat', side, side,
        undefined, hasRenderers ? 'bat' : undefined,
        (format >= 22) === hasRenderers ? undefined : 'The selected bat models use different geometry');
    }
    for (const [metal, first] of [['iron', 4], ['gold', 4], ['diamond', 4], ['copper', 69], ['netherite', 75]] as const) {
      const file = 'armor/horse_armor_' + metal;
      add('horse', first !== 4 && format < first ? undefined : format >= 42 ? 'equipment/horse_body/' + metal : 'horse/' + file,
        first === 4 || babies ? 'horse2/' + file : undefined, 64, 64, undefined, 'horse/' + file,
        format >= 4 ? undefined : 'This horse armor uses an older model and UV layout');
      if (!toBedrock && first === 4 && format < 4) add('horse', 'horse/' + file, 'horse/' + file, 128, 128);
    }
  }
  if (hasRenderers) {
    const snow = folders ? 'snow_golem/snow_golem' : format >= 4 ? 'snow_golem' : 'snowman';
    add('snow_golem', snow, 'snow_golem', 64, 64);
    add('polar_bear', since110 ? 'bear/polarbear' : undefined,
      babies ? 'polar_bear' : 'polarbear', 128, 64, undefined, babies ? 'polarbear' : undefined);
    add('polar_bear', folders ? 'bear/polarbear_baby' : undefined,
      babies ? 'polar_bear/polar_bear_baby' : undefined, 64, 64);
  }
  add('wandering_trader', folders ? 'wandering_trader/wandering_trader' : since114 ? 'wandering_trader' : undefined,
    'wandering_trader', 64, 64);
  add('glow_squid', format >= 7 ? 'squid/glow_squid' : undefined,
    'glow_squid/glow_squid', 64, 32, 'glow');
  add('glow_squid', folders ? 'squid/glow_squid_baby' : undefined,
    babies ? 'glow_squid/glow_squid_baby' : undefined, 32, 32, 'glow');
  add('phantom', folders ? 'phantom/phantom' : format >= 4 ? 'phantom' : undefined,
    'phantom', 64, 64, 'phantom');
  add('enderman', 'enderman/enderman', 'enderman/enderman', 64, 32, 'eyes');
  for (const spider of ['spider', 'cave_spider']) {
    add(spider, 'spider/' + spider, 'spider/' + spider, 64, 32, 'eyes');
  }
  if (hasRenderers) {
    add('ender_dragon', 'enderdragon/dragon', 'dragon/dragon', 256, 256, 'dragon');
    add('ender_dragon', 'enderdragon/dragon_exploding', 'dragon/dragon_exploding', 256, 256);
  }
  for (const variant of ['', '_ashen', '_black', '_chestnut', '_rusty', '_snowy', '_spotted', '_striped', '_woods']) {
    const stem = 'wolf/wolf' + variant;
    const j = format >= 32 || !variant, b = hasRenderers || !variant;
    for (const state of ['', '_angry']) {
      unpaired('wolf', j, b, stem + state, stem + state, 64, 32);
      child('wolf', stem + state, stem + state, 32);
    }
    add('wolf', j ? stem + '_tame' : undefined, b ? stem + '_tame' : undefined, 64, 32, 'collar');
    add('wolf', folders ? stem + '_tame_baby' : undefined, babies ? stem + '_tame_baby' : undefined, 32, 32, 'collar');
  }
  // The renderer still uses a 64×32 net when the released image is 128×64.
  add('ghast', 'ghast/ghast', 'ghast/ghast', 64, 32);
  add('ghast', 'ghast/ghast_shooting', 'ghast/ghast_shooting', 64, 32, babies ? undefined : 'charge');
  // Body and translucent shell read the same 64×32 image. No texel
  // moves, so reduced resolutions with the same aspect ratio work too.
  add('slime', 'slime/slime', 'slime/slime', 2, 1);
  const modernCube = babies || bedrock === '1.21.50';
  add('magma_cube', 'slime/magmacube', babies ? 'slime/magmacube_v2' : 'slime/magmacube',
    64, modernCube ? 64 : 32, 'magma', babies ? 'slime/magmacube' : undefined);

  if (!since110) add('husk', undefined, 'zombie/husk', 64, 32);
  add('drowned', folders ? 'zombie/drowned_baby' : undefined,
    babies ? 'zombie/drowned_baby' : undefined, 64, 64, 'baby-drowned');
  const leather = format >= 42 ? 'equipment/horse_body/leather' : 'horse/armor/horse_armor_leather';
  add('horse', since114 ? leather : undefined, 'horse2/armor/horse_armor_leather', 64, 64, 'horse-leather',
    'horse/armor/horse_armor_leather');
  add('sheep', folders ? 'sheep/sheep_baby' : undefined, babies ? 'sheep/sheep_baby' : undefined, 32, 32, 'lamb');

  // Post Village & Pillage, the biome, occupation and badge are separate layers.
  // Only the adult zombie biome uses hyphens. Both baby controllers use underscores.
  for (const id of ['villager', 'zombie_villager']) {
    const zombie = id === 'zombie_villager';
    const j = id + '/', b = id + '2/';
    const base = zombie ? 'zombie-villager' : 'villager';
    const skin = zombie && format === 1 ? 'zombie/zombie_villager' : j + id;
    add(id, skin, b + base, 64, 64, undefined, since114 ? undefined : j + id,
      since114 ? undefined : 'Pre-1.14 villager skins have clothing baked into a different UV layout');
    // V1 has complete outfits. V2 layers must not win by sorting first.
    const baked = !since114 && (!zombie || format > 1);
    if (!toBedrock && baked) add(id, skin, skin, 64, 64);
    if (zombie && format > 1 && format < 7) add(id, 'zombie/zombie_villager', undefined, 64, 64);
    for (const job of ['butcher', 'farmer', 'librarian', 'priest', 'smith']) {
      const outfit = j + (zombie ? 'zombie_' : '') + job;
      add(id, baked ? outfit : undefined, toBedrock ? undefined : outfit, 64, 64);
    }
    add(id, folders ? j + id + '_baby' : undefined, babies ? b + base + '_baby' : undefined, 64, 64);
    for (const biome of ['desert', 'jungle', 'plains', 'savanna', 'snow', 'swamp', 'taiga']) {
      add(id, since114 ? j + 'type/' + biome : undefined, b + 'biomes/biome' + (zombie ? '-' + biome + '-zombie' : '_' + biome), 64, 64);
      add(id, folders ? j + 'baby/' + biome : undefined,
        babies ? b + 'biomes/biome_' + biome + '_baby' : undefined, 64, 64);
    }
    for (const job of ['armorer', 'butcher', 'cartographer', 'cleric', 'farmer', 'fisherman', 'fletcher',
      'leatherworker', 'librarian', 'mason', 'nitwit', 'shepherd', 'toolsmith', 'weaponsmith']) {
      add(id, since114 ? j + 'profession/' + job : undefined, b + 'professions/' + (job === 'mason' ? 'stonemason' : job), 64, 64, 'tga');
    }
  }
  for (const level of ['stone', 'iron', 'gold', 'emerald', 'diamond']) {
    add('villager', since114 ? 'villager/profession_level/' + level : undefined, 'villager2/levels/level_' + level, 64, 64);
    if (since114) add('zombie_villager', 'zombie_villager/profession_level/' + level, undefined, 64, 64,
      undefined, undefined, 'No profession badge in the Bedrock zombie villager renderer');
  }

  if (format >= 32 && !bedrock.startsWith('1.20.')) {
    add('bogged', 'skeleton/bogged_overlay', 'skeleton/bogged_clothes', 64, 32);
  }
  add('happy_ghast', format >= 63 ? 'ghast/happy_ghast_baby' : undefined,
    babies ? 'happy_ghast/ghastling' : undefined, 64, 64);

  const cats = {
    all_black: 'allblackcat', black: 'tuxedo', british_shorthair: 'britishshorthair', calico: 'calico',
    jellie: 'jellie', persian: 'persian', ragdoll: 'ragdoll', red: 'redtabby', siamese: 'siamese',
    tabby: 'tabby', white: 'white',
  };
  for (const [color, name] of Object.entries(cats)) {
    const adult = 'cat/' + (color === 'siamese' ? 'siamesecat' : name);
    if (since114) add('cat', 'cat/' + (folders ? 'cat_' : '') + color, adult, 64, 32, 'tame-cat');
    else {
      if (!['black', 'red', 'siamese'].includes(color)) add('cat', undefined, adult, 64, 32);
      add('cat', undefined, adult + '_tame', 64, 32);
    }
    add('cat', folders ? 'cat/cat_' + color + '_baby' : undefined, babies ? 'cat/' + name + '_baby' : undefined,
      32, 32, folders && babies ? 'tame-cat' : undefined);
    if (babies && !folders) add('cat', undefined, 'cat/' + name + '_tame_baby', 32, 32);
  }
  if (folders && !babies) add('cat', 'cat/cat_collar_baby', undefined, 32, 32);
  for (const state of ['aggressive', 'brown', 'lazy', 'playful', 'weak', 'worried']) {
    add('panda', since114 ? 'panda/' + (folders ? 'panda_' + state : state + '_panda') : undefined,
      'panda/panda_' + (state === 'weak' ? 'sneezy' : state), 64, 64);
    add('panda', folders ? 'panda/' + state + '_panda_baby' : undefined,
      babies ? 'panda/panda_' + state + '_baby' : undefined, 64, 64);
  }
  for (const marking of ['blackdots', 'white', 'whitedots', 'whitefield']) {
    add('horse', folders ? 'horse/horse_markings_' + marking + '_baby' : undefined,
      babies ? 'horse2/baby_horse_markings_' + marking : undefined, 64, 64);
  }

  const carpet = format >= 42 ? 'equipment/llama_body/' : 'llama/decor/';
  for (const color of ['black', 'blue', 'brown', 'cyan', 'gray', 'green', 'light_blue', 'light_gray',
    'lime', 'magenta', 'orange', 'pink', 'purple', 'red', 'white', 'yellow']) {
    const legacy = color === 'light_gray' ? 'silver' : color;
    const decor = 'llama/decor/decor_' + legacy;
    add('llama', format >= 4 ? carpet + color : format === 3 ? decor : undefined, decor, 128, 64);
    if (format < 3 || (format === 3 && color === 'light_gray')) {
      const stem = 'shulker/shulker_' + legacy;
      add('shulker', format === 3 ? stem : undefined, stem, 64, 64);
    }
  }
  if (format < 4) add('shulker', format === 2 ? 'shulker/endergolem' : undefined, 'shulker/shulker_undyed', 64, 64);
  add('llama', since114 ? carpet + 'trader_llama' : undefined, 'llama/decor/trader_llama_decor', 128, 64);
  add('llama', folders ? carpet + 'trader_llama_baby' : undefined, babies ? 'llama/trader_llama_baby' : undefined, 64, 64);
  for (const material of ['iron', 'gold', 'diamond', 'copper', 'netherite']) {
    add('nautilus', format >= 75 ? 'equipment/nautilus_body/' + material : undefined,
      babies ? 'nautilus/armor/nautilus_armor_' + material : undefined, 128, 128);
  }
  add('nautilus', format >= 75 ? 'equipment/nautilus_saddle/saddle' : undefined,
    babies ? 'nautilus/nautilus_saddle' : undefined, 128, 128);
  add('pig', regional ? 'equipment/pig_saddle/saddle' : 'pig/pig_saddle',
    babies ? 'saddle_v2' : 'pig/pig_saddle', 64, babies ? 64 : 32,
    babies ? undefined : 'saddled-pig', babies ? 'pig/pig_saddle' : undefined);
}

// The five older Bedrock releases mark 24 texels on the charging face.
export function chargeAlpha(x: number, y: number) {
  const dx = Math.abs(x - 23.5);
  if (y === 20 || y === 21) return dx >= 2.5 && dx <= 3.5 ? 3 : 255;
  if (y === 26 || y === 30) return dx < 1 ? 3 : 255;
  return y >= 27 && y <= 29 && dx < 2 ? 3 : 255;
}

// geometry.lavaslime reuses top and bottom faces across slices. Its successor
// separates them. Collapsing two different subtexels would corrupt both faces.
const oldMagma = [[0, 0], [0, 1], [24, 10], [24, 19], [0, 4], [0, 5], [0, 6], [0, 7], [0, 16]];

export function convertMagmaSheet(
  image: DecodedRgbaImage, changeHeight: boolean, toBedrock: boolean, pbr: boolean,
): Uint8Array | null {
  const { width, height, rgba } = image;
  const scale = width / 64;
  const oldSource = height < width;
  const oldTarget = changeHeight ? !oldSource : oldSource;
  const rows = oldTarget ? width / 2 : width;
  if (width * rows > MAX_IMAGE_PIXELS) return null;
  const out = changeHeight ? new Uint8Array(width * rows * 4) : rgba.slice();
  const written = changeHeight && oldTarget ? new Uint8Array(64 * 32) : undefined;
  const encoded: (boolean | undefined)[] = [];
  for (const [index, [u, v]] of oldMagma.entries()) {
    const core = index === 8;
    const region = core ? 1 : 0;
    const mx = core ? 24 : index < 4 ? 0 : 32;
    const my = core ? 40 : index % 4 * 9;
    const edge = core ? 4 : 8;
    const code = core ? 29 : 126;
    for (let y = 0; y < (core ? 8 : 9); y++) {
      const inset = y < edge ? edge : 0;
      for (let x = inset; x < edge * 4 - inset; x++) {
        const old = (v + y) * 64 + u + x;
        const check = written?.[old];
        if (written) written[old] = 1;
        const from = ((oldSource ? v : my) + y) * width + (oldSource ? u : mx) + x;
        const to = ((oldTarget ? v : my) + y) * width + (oldTarget ? u : mx) + x;
        for (let dy = 0; dy < scale; dy++) {
          let a = (from * scale + dy * width) * 4;
          let b = (to * scale + dy * width) * 4;
          for (let dx = 0; dx < scale; dx++, a += 4, b += 4) {
            let alpha = rgba[a + 3];
            if (!pbr && alpha) {
              if (alpha !== 255 && (toBedrock || alpha !== code)) return null;
              if (encoded[region] !== undefined && encoded[region] !== (alpha !== 255)) return null;
              encoded[region] = alpha !== 255;
              alpha = toBedrock ? code : 255;
            }
            if (check && (out[b] !== rgba[a] || out[b + 1] !== rgba[a + 1] ||
                out[b + 2] !== rgba[a + 2] || out[b + 3] !== alpha)) return null;
            out[b] = rgba[a];
            out[b + 1] = rgba[a + 1];
            out[b + 2] = rgba[a + 2];
            out[b + 3] = alpha;
          }
        }
      }
    }
  }
  return (toBedrock && !pbr ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, rows, out);
}

export function projectCowMuzzle({ width, rgba }: DecodedRgbaImage, depth: 1 | 2, pbr: boolean) {
  // Both modern 6x3 fronts begin at (2,34). They cover the bottom
  // three rows of the 8x8 face at (6,6). All other old faces stay put.
  const scale = width / 64;
  if (!pbr) {
    // Depth is two on Java and one on Bedrock. Refuse extra lower
    // artwork or a see-through front: there is no second layer on target.
    for (let y = 32 * scale; y < width; y++) {
      const caps = y < 34 * scale;
      const side = (caps ? 2 : 2 - depth) * scale;
      for (let x = 0; x < width; x++) {
        const alpha = rgba[(y * width + x) * 4 + 3];
        if (y < (34 - depth) * scale || y >= 37 * scale || x < side || x >= 16 * scale - side) {
          if (alpha) return null;
        } else if (!caps && x >= 2 * scale && x < 8 * scale && alpha !== 255) return null;
      }
    }
  }
  for (let row = 0; row < 3 * scale; row++) {
    const start = ((34 * scale + row) * width + 2 * scale) * 4;
    rgba.copyWithin(((11 * scale + row) * width + 7 * scale) * 4, start, start + 24 * scale);
  }
  return rgba.subarray(0, width * width * 2);
}

// Java 1.15+ samples a single plane for each wing membrane. The Bedrock
// dragon samples two neighboring 56x56 faces per plane, in the same order.
export function copyDragonUnderside({ width, rgba }: DecodedRgbaImage) {
  const scale = width / 256;
  const bytes = 56 * scale * 4;
  for (let y = 88 * scale; y < 200 * scale; y++) {
    const start = 4 * width * y;
    rgba.copyWithin(start + bytes, start, start + bytes);
  }
}

// These controllers select a second whole skin. The ordinary skin must
// survive even if its optional state cannot be represented on the other end.
function convertExtraSkin(
  image: DecodedRgbaImage, peer: DecodedRgbaImage | null | undefined, target: string,
  alternate: string, companion: string, toBedrock: boolean, cat: boolean,
): TextureConversion {
  const { width, height, rgba } = image;
  const ordinary = toBedrock ? [{ path: target, bytes: encodeRgbaToPngSync(width, height, rgba) }] : [];
  const reject = (warning: string) => ({ files: ordinary, warning });
  if (!peer || peer.width !== width || peer.height !== height) {
    return reject('A matching base and secondary skin at the same resolution are required');
  }
  const base = toBedrock ? rgba : peer.rgba;
  const extra = toBedrock ? peer.rgba : rgba;
  const out = toBedrock ? base.slice() : new Uint8Array(base.length);
  const scale = width / 64;
  const fur = alternate.endsWith('_baby.tga') ? 1 : 4;
  let marked = false, unmarked = false, changed = false;
  for (let p = 0; p < out.length; p += 4) {
    const a = extra[p + 3], b = base[p + 3];
    const different = extra[p] !== base[p] || extra[p + 1] !== base[p + 1] || extra[p + 2] !== base[p + 2];
    if (cat) {
      if (toBedrock && b && b !== 255) return reject('Partial cat opacity cannot encode the collar material');
      if (!a || (!toBedrock && a === fur)) {
        if (toBedrock && b) out[p + 3] = fur;
        if (!toBedrock && (!!a !== !!b || (a && different))) changed = true;
        if (toBedrock ? b : a) unmarked = true;
        continue;
      }
      if (a !== 255) return reject('Unrecognized cat fur or collar opacity');
    } else {
      if (toBedrock ? !a : a === b && (!a || !different)) continue;
      // The 16×14×16 body is the only box covered by the Java saddle.
      const x = p / 4 % width, y = Math.floor(p / 4 / width);
      if (a !== 255 || b !== 255 || y >= 30 * scale || (y < 16 * scale && (x < 16 * scale || x >= 48 * scale))) {
        return reject('Strider saddle needs opaque artwork on the body faces');
      }
    }
    out.set(extra.subarray(p, p + 4), p);
    marked = true;
  }
  if (!marked || (cat && !unmarked)) return reject('No distinct secondary skin mask could be identified');
  if (toBedrock) {
    const encoded = (cat ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, out);
    return { files: [{ path: alternate, bytes: encoded }, ...ordinary], merged: [companion] };
  }
  return {
    files: [{ path: companion, bytes: encodeRgbaToPngSync(width, height, out) }],
    warning: changed ? 'Only the collar is shared in Java. Differences in tamed fur were not copied'
      : cat ? undefined : 'Only visible saddle differences from the ordinary strider can be recovered',
  };
}

export function convertMobLayer(
  bytes: Uint8Array, ref: {
    target: string; width: number; height: number; material?: Material; alternate?: string; copyWing?: boolean; legacyTrim?: boolean; legacyCollar?: boolean; preferTga?: boolean;
  }, companion: string, toBedrock: boolean, peer?: Uint8Array,
): TextureConversion {
  const { target, material } = ref;
  if (material === 'lamb') return convertLamb(bytes, target, companion, toBedrock, peer);
  const image = decodeImageToRgbaSync(bytes);
  if (!image || image.width % ref.width || image.height !== image.width / ref.width * ref.height) {
    return { files: [], warning: 'Body does not match the vanilla model atlas at integer scale' };
  }
  const { width, height, rgba } = image;
  const overlay = peer && decodeImageToRgbaSync(peer);
  if (ref.alternate) return convertExtraSkin(image, overlay, target, ref.alternate, companion, toBedrock, material === 'tame-cat');
  if (material === 'tack') return convertMountLayers(image, target, companion, toBedrock, overlay);
  if (peer && (!overlay || overlay.width !== width || overlay.height !== height)) {
    return { files: [], warning: 'The material mask must match the body resolution' };
  }
  if (material === 'saddled-pig') return convertSaddledPig(image, overlay ?? undefined, target, toBedrock);
  if (material === 'baby-drowned') return convertBabyDrownedTexture(image, target, companion, toBedrock, overlay ?? undefined, ref.preferTga);
  if (material === 'frostbite') return convertFrostbiteTexture(image, target, companion, toBedrock, overlay ?? undefined);
  if (material === 'horse-leather') return convertHorseLeather(image, target, companion, toBedrock, !!ref.legacyTrim, overlay ?? undefined);
  const collar = material === 'collar';
  const dragon = material === 'dragon';
  // The pale adult wolf uses 4 for untinted fur. Other coats use 1.
  const body = !collar ? 255 : ref.legacyCollar ? 0 : /\/wolf_tame\./.test(target) ? 4 : 1;
  const marker = collar || dragon ? 255 : material === 'phantom' ? 18 : 3;
  if (toBedrock && collar && !overlay) {
    return { files: [], warning: 'Tamed wolves require their matching collar mask' };
  }
  if (!toBedrock && ref.legacyCollar && !overlay) {
    return { files: [], warning: 'Legacy wolf body opacity requires the matching wolf.png' };
  }
  if (ref.copyWing) copyDragonUnderside(image);
  const layer = toBedrock ? overlay?.rgba : dragon ? undefined : new Uint8Array(rgba.length);
  let marked = false;
  let untinted = false;
  for (let p = 0; p < rgba.length; p += 4) {
    const a = rgba[p + 3];
    if (toBedrock) {
      if (a && a !== 255 && !dragon) return { files: [], warning: 'Partial opacity cannot be encoded as a Bedrock material' };
      if (!layer?.[p + 3]) {
        if (a && collar) rgba[p + 3] = body;
        continue;
      }
      if (layer[p + 3] !== 255) return { files: [], warning: 'Partial mask opacity cannot be packed' };
      rgba.set(layer.subarray(p, p + 3), p);
      rgba[p + 3] = marker;
    } else {
      if (!layer) continue;
      if (ref.legacyCollar && overlay) {
        // In the two older Bedrock samples, alpha zero also stores visible
        // untinted RGB. Only the ordinary skin distinguishes fur from air.
        const coverage = overlay.rgba[p + 3];
        if (!coverage && !a) continue;
        if (coverage !== 255) return { files: [], warning: 'Incompatible legacy wolf opacity and collar masks' };
      } else if (!a) continue;
      if (a === body) {
        untinted = true;
        rgba[p + 3] = 255;
        continue;
      }
      if (material === 'phantom' && (a === 252 || a === 253)) continue;
      if (a !== marker) return { files: [], warning: 'Unrecognized Bedrock material alpha' };
      rgba[p + 3] = 255;
      layer.set(rgba.subarray(p, p + 4), p);
    }
    marked = true;
  }
  if (collar && (!marked || (!toBedrock && !untinted))) {
    return { files: [], warning: 'Cannot distinguish dyed collar and untinted fur on this sheet' };
  }
  const files = [{ path: target, bytes: (toBedrock ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, rgba) }];
  if (!toBedrock && layer && marked) files.push({ path: companion, bytes: encodeRgbaToPngSync(width, height, layer) });
  return {
    files, merged: toBedrock && peer ? [companion] : undefined,
    warning: dragon ? 'The dragon has no separate Bedrock eyes mask. Only the visible colors can be transferred'
      : marked ? 'The mask shares a single Bedrock color with the body. Covered colors cannot be recovered'
      : 'No eye mask supplied. Only the body was converted',
  };
}


export function hasPigOverlay(image: DecodedRgbaImage) {
  for (let i = image.rgba.length / 2 + 3; i < image.rgba.length; i += 4) {
    if (image.rgba[i]) return true;
  }
  return false;
}

export function pigSaddleFace(x: number, y: number, scale: number) {
  return y >= 16 * scale ? y < 32 * scale && x >= 28 * scale
    : y >= 8 * scale && x >= 36 * scale && x < 56 * scale;
}

// controller.render.pig selects the entire saddled skin, unlike the later
// controller.render.saddle which draws a second body box. Only changes on
// the 10×16×8 body net can be a separate Java saddle.
function convertSaddledPig(
  image: DecodedRgbaImage, body: DecodedRgbaImage | undefined, target: string, toBedrock: boolean,
): TextureConversion {
  if (!body) return { files: [], warning: 'Legacy pig saddle requires its matching body' };
  const { width, height, rgba } = image;
  const scale = width / 64;
  if (toBedrock && height === width && hasPigOverlay(body)) {
    return { files: [], warning: 'Artwork outside the legacy pig body UVs cannot be merged with a saddle' };
  }
  const rows = toBedrock || target.endsWith('/pig/pig_saddle.png') ? width / 2 : width;
  if (width * rows > MAX_IMAGE_PIXELS) return { files: [], warning: 'Expanded saddle exceeds the image limit' };
  const out = toBedrock ? body.rgba.slice(0, width * rows * 4) : new Uint8Array(width * rows * 4);
  let found = false;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = (y * width + x) * 4;
      const a = rgba[at + 3], b = body.rgba[at + 3];
      if (toBedrock ? !a : a === b && (!a || (rgba[at] === body.rgba[at] &&
          rgba[at + 1] === body.rgba[at + 1] && rgba[at + 2] === body.rgba[at + 2]))) continue;
      if (!pigSaddleFace(x, y, scale) || a !== 255 || b !== 255) {
        return { files: [], warning: 'Saddle and pig body have incompatible opacity or differences outside the body UVs' };
      }
      out.set(rgba.subarray(at, at + 4), at);
      found = true;
    }
  }
  if (!found) return { files: [], warning: 'No separate pig saddle colors could be identified' };
  return {
    files: [{ path: target, bytes: encodeRgbaToPngSync(width, rows, out) }],
    warning: toBedrock ? undefined : 'Only saddle pixels different from the unsaddled skin can be extracted',
  };
}

// geometry.sheep.baby samples one 32x32 sheet. Both Java layers use its
// left half on a 64x32 atlas. Alpha 1 marks untinted skin and 255 dyed wool.
function convertLamb(
  bytes: Uint8Array, target: string, woolPath: string, toBedrock: boolean, peer?: Uint8Array,
): TextureConversion {
  const image = decodeImageToRgbaSync(bytes);
  if (!image || image.height % 32 || image.width !== image.height * (toBedrock ? 2 : 1)) {
    return { files: [], warning: 'Expected a Java 64x32 or Bedrock 32x32 baby sheep sheet at integer scale' };
  }
  const { height: side, rgba } = image;
  if (toBedrock) {
    const wool = peer && decodeImageToRgbaSync(peer);
    if (!wool || wool.width !== image.width || wool.height !== side) {
      return { files: [], warning: 'Baby sheep body and wool must be supplied together at the same resolution' };
    }
    const out = new Uint8Array(side * side * 4);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const from = (y * side * 2 + x) * 4;
        const to = (y * side + x) * 4;
        const skin = rgba[from + 3], tint = wool.rgba[from + 3];
        if (rgba[from + side * 4 + 3] || wool.rgba[from + side * 4 + 3]) {
          return { files: [], warning: 'Unexpected artwork in the unused half of the baby sheep atlas' };
        }
        if ((skin && skin !== 255) || (tint && (tint !== 255 || !skin ||
            rgba[from] !== wool.rgba[from] || rgba[from + 1] !== wool.rgba[from + 1] ||
            rgba[from + 2] !== wool.rgba[from + 2]))) {
          return { files: [], warning: 'The baby sheep tint mask cannot encode distinct colors or partial opacity' };
        }
        out[to] = rgba[from];
        out[to + 1] = rgba[from + 1];
        out[to + 2] = rgba[from + 2];
        out[to + 3] = tint || (skin ? 1 : 0);
      }
    }
    return { files: [{ path: target, bytes: encodeRgbaToTgaSync(side, side, out) }], merged: [woolPath] };
  }
  if (side * 2 > MAX_IMAGE_DIMENSION || side * side * 2 > MAX_IMAGE_PIXELS) {
    return { files: [], warning: 'Expanded baby sheep atlas exceeds the image limit' };
  }
  const body = new Uint8Array(rgba.length * 2);
  const wool = new Uint8Array(body.length);
  let hasSkin = false;
  for (let i = 0; i < rgba.length; i += 4) {
    const alpha = rgba[i + 3];
    if (!alpha) continue;
    if (alpha !== 1 && alpha !== 255) return { files: [], warning: 'Unknown baby sheep tint mask' };
    hasSkin ||= alpha === 1;
    const at = i + Math.floor(i / (4 * side)) * side * 4;
    body.set(rgba.subarray(i, i + 3), at);
    body[at + 3] = 255;
    if (alpha === 255) wool.set(rgba.subarray(i, i + 4), at);
  }
  if (!hasSkin) return { files: [], warning: 'No untinted skin marker on the baby sheep sheet' };
  return { files: [
    { path: target, bytes: encodeRgbaToPngSync(side * 2, side, body) },
    { path: woolPath, bytes: encodeRgbaToPngSync(side * 2, side, wool) },
  ] };
}

// horse.v4 samples one TGA. The armor uses 255 for dye, low nonzero values
// (2, 3, 4 in the release sheets) for fixed trim, and zero for empty texels.
function convertHorseLeather(
  image: DecodedRgbaImage, target: string, companion: string, toBedrock: boolean,
  legacy: boolean, overlay?: DecodedRgbaImage,
): TextureConversion {
  if (toBedrock && !legacy && !overlay) return { files: [], warning: 'Horse armor requires its matching leather trim' };
  const { width, height, rgba } = image;
  const trim = toBedrock || legacy ? undefined : new Uint8Array(rgba.length);
  let hasTrim = false;
  let overlap = false;
  for (let p = 0; p < rgba.length; p += 4) {
    const alpha = rgba[p + 3];
    if (toBedrock) {
      const fixed = overlay?.rgba[p + 3] ?? 0;
      if ((alpha && alpha !== 255) || (fixed && fixed !== 255)) {
        return { files: [], warning: 'Partial horse armor opacity cannot be encoded in the dye mask' };
      }
      if (!fixed || !overlay) continue;
      overlap ||= alpha !== 0;
      rgba.set(overlay.rgba.subarray(p, p + 3), p);
      rgba[p + 3] = 3;
    } else {
      if (!alpha || alpha === 255) continue;
      if (alpha < 2 || alpha > 4) return { files: [], warning: 'Unknown horse leather armor dye mask' };
      if (!trim) return { files: [], warning: 'This Java version has no independent horse armor trim layer' };
      trim.set(rgba.subarray(p, p + 3), p);
      trim[p + 3] = 255;
      rgba.fill(0, p, p + 4);
      hasTrim = true;
    }
  }
  const files = [{ path: target, bytes: (toBedrock ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, rgba) }];
  if (trim) files.push({ path: companion, bytes: encodeRgbaToPngSync(width, height, trim) });
  return {
    files, merged: overlay ? [companion] : undefined,
    warning: overlap ? 'Fixed horse armor trim hides the covered dye pixels'
      : trim && !hasTrim ? 'No fixed-color horse armor mask found. The trim layer is empty' : undefined,
  };
}
