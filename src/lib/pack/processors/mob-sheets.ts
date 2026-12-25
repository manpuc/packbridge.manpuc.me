import type { JavaVersion } from '../versions';
import type { TextureConversion } from './vanilla-entity-textures';
import { decodeImageToRgbaSync, encodeRgbaToPngSync, encodeRgbaToTgaSync, MAX_IMAGE_DIMENSION, MAX_IMAGE_PIXELS } from './image';

// Only samples with a pinned release and a resolved renderer are eligible.
// The Java and Bedrock folder/layout transitions are independent.
const releases = ['1.20.0', '1.20.50', '1.20.80', '1.21.0', '1.21.50', '1.26.50', '1.26.60', '1.26.70'];

export function mobVersions(java: JavaVersion | null | undefined, bedrock: string | undefined) {
  if (!java || !bedrock || !releases.includes(bedrock)) return;
  return {
    java, bedrock,
    folders: java.packFormat >= 84,
    babies: bedrock.startsWith('1.26.'),
    since114: java.packFormat >= 5 || java.id === '1.14.0',
    since110: java.packFormat >= 3 || java.id === '1.10.0',
  };
}

export type MobVersions = NonNullable<ReturnType<typeof mobVersions>>;
export type Material = 'glow' | 'magma' | 'phantom' | 'tga' | 'lamb';

export function visitMobSheets({ java, bedrock, folders, babies, since114, since110 }: MobVersions, add: (
  role: string, je: string | undefined, be: string | undefined, width: number, height: number,
  material?: Material, old?: string, blocked?: string,
) => void) {
  const format = java.packFormat;
  const hasRenderers = bedrock !== '1.20.0' && bedrock !== '1.20.50';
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
  const modernCube = babies || bedrock === '1.21.50';
  add('magma_cube', 'slime/magmacube', babies ? 'slime/magmacube_v2' : 'slime/magmacube',
    64, modernCube ? 64 : 32, 'magma', babies ? 'slime/magmacube' : undefined,
    modernCube === (format >= 46) ? undefined : 'Magma cube sheets use different slice layouts in these versions');

  if (!since110) add('husk', undefined, 'zombie/husk', 64, 32);
  add('sheep', folders ? 'sheep/sheep_baby' : undefined, babies ? 'sheep/sheep_baby' : undefined, 32, 32, 'lamb');

  // Post Village & Pillage, the biome, occupation and badge are separate layers.
  // Only the adult zombie biome uses hyphens. Both baby controllers use underscores.
  if (since114) {
    for (const id of ['villager', 'zombie_villager']) {
      const zombie = id === 'zombie_villager';
      const j = id + '/', b = id + '2/';
      const base = zombie ? 'zombie-villager' : 'villager';
      add(id, j + id, b + base, 64, 64);
      add(id, folders ? j + id + '_baby' : undefined, babies ? b + base + '_baby' : undefined, 64, 64);
      for (const biome of ['desert', 'jungle', 'plains', 'savanna', 'snow', 'swamp', 'taiga']) {
        add(id, j + 'type/' + biome, b + 'biomes/biome' + (zombie ? '-' + biome + '-zombie' : '_' + biome), 64, 64);
        add(id, folders ? j + 'baby/' + biome : undefined,
          babies ? b + 'biomes/biome_' + biome + '_baby' : undefined, 64, 64);
      }
      for (const job of ['armorer', 'butcher', 'cartographer', 'cleric', 'farmer', 'fisherman', 'fletcher',
        'leatherworker', 'librarian', 'mason', 'nitwit', 'shepherd', 'toolsmith', 'weaponsmith']) {
        add(id, j + 'profession/' + job, b + 'professions/' + (job === 'mason' ? 'stonemason' : job), 64, 64, 'tga');
      }
    }
    for (const level of ['stone', 'iron', 'gold', 'emerald', 'diamond']) {
      add('villager', 'villager/profession_level/' + level, 'villager2/levels/level_' + level, 64, 64);
    }
  }

  if (format >= 32 && !bedrock.startsWith('1.20.')) {
    add('bogged', 'skeleton/bogged_overlay', 'skeleton/bogged_clothes', 64, 32);
  }
  if (format >= 6) add('strider', 'strider/strider_cold', 'strider/strider_suffocated', 64, 128);
  add('happy_ghast', format >= 63 ? 'ghast/happy_ghast_baby' : undefined,
    babies ? 'happy_ghast/ghastling' : undefined, 64, 64);

  const cats = {
    all_black: 'allblackcat', black: 'tuxedo', british_shorthair: 'britishshorthair', calico: 'calico',
    jellie: 'jellie', persian: 'persian', ragdoll: 'ragdoll', red: 'redtabby', siamese: 'siamese',
    tabby: 'tabby', white: 'white',
  };
  for (const [color, name] of Object.entries(cats)) {
    add('cat', folders ? 'cat/cat_' + color + '_baby' : undefined, babies ? 'cat/' + name + '_baby' : undefined, 32, 32);
  }
  for (const state of ['aggressive', 'brown', 'lazy', 'playful', 'weak', 'worried']) {
    if (since114) {
      add('panda', 'panda/' + (folders ? 'panda_' + state : state + '_panda'),
        'panda/panda_' + (state === 'weak' ? 'sneezy' : state), 64, 64);
    }
    add('panda', folders ? 'panda/' + state + '_panda_baby' : undefined,
      babies ? 'panda/panda_' + state + '_baby' : undefined, 64, 64);
  }
  for (const marking of ['blackdots', 'white', 'whitedots', 'whitefield']) {
    add('horse', folders ? 'horse/horse_markings_' + marking + '_baby' : undefined,
      babies ? 'horse2/baby_horse_markings_' + marking : undefined, 64, 64);
  }

  const carpet = format >= 42 ? 'equipment/llama_body/' : 'llama/decor/';
  if (format >= 4) {
    for (const color of ['black', 'blue', 'brown', 'cyan', 'gray', 'green', 'light_blue', 'light_gray',
      'lime', 'magenta', 'orange', 'pink', 'purple', 'red', 'white', 'yellow']) {
      add('llama', carpet + color, 'llama/decor/decor_' + (color === 'light_gray' ? 'silver' : color), 128, 64);
    }
    if (since114) add('llama', carpet + 'trader_llama', 'llama/decor/trader_llama_decor', 128, 64);
  }
  add('llama', folders ? carpet + 'trader_llama_baby' : undefined, babies ? 'llama/trader_llama_baby' : undefined, 64, 64);
  for (const material of ['iron', 'gold', 'diamond', 'copper', 'netherite']) {
    add('nautilus', format >= 75 ? 'equipment/nautilus_body/' + material : undefined,
      babies ? 'nautilus/armor/nautilus_armor_' + material : undefined, 128, 128);
  }
  add('nautilus', format >= 75 ? 'equipment/nautilus_saddle/saddle' : undefined,
    babies ? 'nautilus/nautilus_saddle' : undefined, 128, 128);
  if (format >= 55 && babies) add('pig', 'equipment/pig_saddle/saddle', 'saddle_v2', 64, 64);
}

// The central 4×4×4 cube uses a different material code from the eight slices.
// Its net starts at (24,40) on the new sheet and (0,16) on the original.
export function magmaAlpha(x: number, y: number, modern: boolean) {
  const u = x - (modern ? 24 : 0);
  const v = y - (modern ? 40 : 16);
  const inside = v >= 0 && v < 8 && (v < 4 ? u >= 4 && u < 12 : u >= 0 && u < 16);
  return inside ? 29 : 126;
}

export function convertPhantom(
  bytes: Uint8Array, target: string, javaEyes: string, toBedrock: boolean, peer?: Uint8Array,
): TextureConversion {
  const image = decodeImageToRgbaSync(bytes);
  if (!image || image.width !== image.height || image.width % 64 !== 0) {
    return { files: [], warning: 'Expected a 64x64 multiple for the Phantom' };
  }
  const { width, height, rgba } = image;
  const eyes = peer && decodeImageToRgbaSync(peer);
  if (peer && (!eyes || eyes.width !== width || eyes.height !== height)) {
    return { files: [], warning: 'Phantom eyes must match the body resolution' };
  }
  const layer = toBedrock ? eyes?.rgba : new Uint8Array(rgba.length);
  let marked = false;
  for (let p = 0; p < rgba.length; p += 4) {
    const a = rgba[p + 3];
    if (a !== 0 && a !== 255 && (toBedrock || (a !== 18 && a !== 252 && a !== 253))) {
      return { files: [], warning: 'Unrecognized Phantom material alpha' };
    }
    if (!layer) continue;
    if (toBedrock) {
      if (!layer[p + 3]) continue;
      if (layer[p + 3] !== 255) return { files: [], warning: 'Partial Phantom eye opacity cannot be packed' };
      rgba.set(layer.subarray(p, p + 3), p);
      rgba[p + 3] = 18;
    } else {
      if (a !== 18) continue;
      rgba[p + 3] = 255;
      layer.set(rgba.subarray(p, p + 4), p);
    }
    marked = true;
  }
  const files = [{ path: target, bytes: (toBedrock ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(width, height, rgba) }];
  if (!toBedrock && layer && marked) files.push({ path: javaEyes, bytes: encodeRgbaToPngSync(width, height, layer) });
  return {
    files, merged: peer ? [javaEyes] : undefined,
    warning: marked ? 'Phantom eye pixels share a single Bedrock color with the body; the covered color cannot be recovered'
      : 'No Phantom eye mask supplied; only the body was converted',
  };
}

// geometry.sheep.baby samples one 32x32 sheet. Both Java layers use its
// left half on a 64x32 atlas. Alpha 1 marks untinted skin and 255 dyed wool.
export function convertLamb(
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
