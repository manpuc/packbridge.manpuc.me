import { chargeAlpha, copyDragonUnderside, hasPigOverlay, convertMagmaSheet, visitMobSheets, type Material, type MobVersions } from './mob-sheets';
import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { alignDolphin } from './dolphin-textures';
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
  blocked?: string;
  material?: Material;
  preferTga?: boolean;
  companion?: string;
  copyWing?: boolean;
  swapSaddle?: boolean;
  changeHeight?: boolean;
  baseSkin?: Uint8Array;
  alternate?: string;
  legacyCollar?: boolean;
  legacyTrim?: boolean;
  shared?: boolean;
  model?: string;
}

function usesStandardLayer(bytes: Uint8Array, layer: string, texture: string, hasTrim = false): boolean {
  try {
    const descriptor = parseJsonc(strFromU8(bytes)) as { layers?: Record<string, { texture?: string; dyeable?: unknown }[]> };
    const layers = descriptor?.layers?.[layer];
    if (!Array.isArray(layers) || layers.length !== (hasTrim ? 2 : 1) ||
        layers[0]?.texture !== 'minecraft:' + texture) return false;
    if (texture === 'leather') {
      return !!layers[0].dyeable && Object.keys(layers[0]).length === 2 &&
        (!hasTrim || (layers[1]?.texture === 'minecraft:leather_overlay' && Object.keys(layers[1]).length === 1));
    }
    return Object.keys(layers[0]).length === 1;
  } catch {
    return false;
  }
}

// Mojang/bedrock-samples 46ba6ea, 15701fa and 8f675ac. An unmodified
// definition bundled alongside a recolor is not a custom renderer.
// Match the full parsed definition (including inactive generations), not
// just the filename or identifier. Unrecognized files keep the usual guards.
export async function bundledMobDefinitions(entries: Iterable<[string, Uint8Array]>, version: string) {
  const verified = new Set<string>();
  if (!globalThis.crypto?.subtle || !['1.26.50', '1.26.60', '1.26.70'].includes(version)) return verified;
  const hashes: Record<string, string | undefined> = {
    'entity/blaze.entity.json': 'H14zhWT5mOBurSdzjWmOuxV8LR5YkfrF2B+LtODjUeI=',
    'entity/blaze.v1.0.entity.json': 'KFoZx/qOVFAR9dKEFdCtT4SOmoDmcebQ+9NzUzNh1AY=',
    'entity/dolphin.entity.json': 'R6Id5DYeS9qAic6kJh73jnPudZLNTi7O4ql/VQig1/4=',
    'entity/drowned.entity.json': version === '1.26.70' ? 'Ely1TiB2AvG9YqmFze2RanQF5qwTukn6C4Pv80jPrF4=' : 'nV43i1X/aVxxL1jsbuMJcrCIDW6uRyZ/v2AQkgIomuo=',
    'entity/drowned.v1.0.entity.json': 'BYTYvDaA5iijEtIaVN07GDTK761GbZXpWblzjyS+NE8=',
    'entity/fox.entity.json': '+3HKDz/9s/+rX6IQQJAfAa4pNOGi4wNiZ9+ZKO0GCfk=',
    'entity/frostbite.entity.json': version === '1.26.70' ? 'O2YDzmHqUd5AAN3RGvVj5yu37+itFd4GhlmN8IA6Sak=' : undefined,
    'entity/magma_cube.entity.json': 'EbqSov4eCUcpR7mhk6GnQwnPY148kG9DTHhcy92ajME=',
    'entity/slime.entity.json': 'ZEMjshCB4bLLDYSaIDsXP2a7m5reZdyTRk+G3FKBSM4=',
    'models/entity/baby_dolphin.geo.json': 'us75a7fDX6+oRkF7TqzTpgT/r1OPjMWaTZMtZZ6Pddo=',
    'models/entity/baby_fox.geo.json': 'jMrxYVp8YosN80T0sIruSoErsUKJyy5fUUIIxWwUb6c=',
    'models/entity/blaze.geo.json': '7C9IwfMEGBnvfsJH+8Eb3H1m67Qm3evjLiZODpgKRRs=',
    'models/entity/dolphin.geo.json': 'm9/1rjcfpL+JWk4OJNfYBfWR2+wJcOWzPbLqD/iizlo=',
    'models/entity/drowned.geo.json': version === '1.26.50' ? 'QfddyN1QvZfTSVsHnGa9MhIExU6FwJ2/NyRbcyIrlBk=' : 'qoSx1P+xIL0j+iLJXO9f8yYjbssmwHZAipYO5F0/460=',
    'models/entity/drowned_v1.0.geo.json': '079gRvkPI7YEjGilc+3cE4HcZGy9xuGmOrmTR7dz6Z4=',
    'models/entity/fox.geo.json': 'NK+/EZYI5uqndFE1Yx/DdSGl2F/FKSYDajey5icd7Lo=',
    'models/entity/frostbite.geo.json': version === '1.26.70' ? 'l0VrzuCF8yTGlcmDxkBCxt6iRj3QgrcebHIOO8V+4+E=' : undefined,
    'models/entity/magma_cube.geo.json': 'bPCoQTaHqrjmrEWD3N5nxB6lwA4yocweb4MzcGzxR7k=',
    'models/entity/magma_cube_v2.geo.json': 'I2OIwbrf8e2hPTD/UUorLTAGLxzT7sBVTt+hJJ4n3CU=',
    'models/entity/slime.geo.json': 'UEyc+GnINdi6bh43ja6WFH4MMsI7Mr3NljIj4w5v1tI=',
    'models/entity/slime_armor.geo.json': 'lu1cgtMItvU1VXc9sommzInCni1pggluUs3D4oJhqw8=',
    'render_controllers/blaze.render_controllers.json': 'G2zgBGrJNugO3z5i2eZQc4xOaueeqt38zs2ivqXuoy8=',
    'render_controllers/dolphin.render_controllers.json': '/4s5kgFukHPq+kt9QMheRdFj17ebLMzjM2wjnt2LbGM=',
    'render_controllers/dolphin.v2.render_controllers.json': 'omFg7QvzfzaNzr/MgogUOX1b3h7fqpSeAliqXPClCJc=',
    'render_controllers/drowned.render_controllers.json': 'e0GdWCHCOgyD370JnPNn/QwcjvoWcgka7N6iCkjputY=',
    'render_controllers/fox.render_controllers.json': '1yRl4gT1zabjc25259WQ2qMnaWyikz8U7WQQFn5tUhI=',
    'render_controllers/fox.v2.render_controllers.json': 'tLLv8jfWWKOIqaR9ItIE7ttomqM07qNh/ZXeU7gKbdE=',
    'render_controllers/frostbite.render_controllers.json': version === '1.26.70' ? 'BaFLyfIDJUIisINXCaCYr7JAX2r/54zNi2iNzS45WYk=' : undefined,
    'render_controllers/magma_cube.render_controllers.json': 'siLLskTT7Xsw79Q3x1cj4hRX0nbeYC9KldZnaxocqMQ=',
    'render_controllers/slime.render_controllers.json': 'XiFy1tjtqiLBpEMc1FucruNQEdy3y70VthqJqMlkcn0=',
    'render_controllers/slime_armor.render_controllers.json': '8KImmbI4x1r6Vo5GQptkPRNhzBxKBSBUl0YYWleUI0E=',
    'render_controllers/zombie.v2.render_controllers.json': 'NkUqXRIrbN9wEoYZgL0GR2h9vekUUKmBUjuYFPf3QgQ=',
  };
  for (const [path, bytes] of entries) {
    if (!Object.hasOwn(hashes, path) || !hashes[path] || bytes.length > 65536) continue;
    try {
      const json = JSON.stringify(parseJsonc(strFromU8(bytes)));
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(json));
      if (btoa(String.fromCharCode(...new Uint8Array(digest))) === hashes[path]) verified.add(path);
    } catch {
      // Invalid JSON or unavailable Web Crypto cannot establish a match.
    }
  }
  return verified;
}

// A generated texture name may predate the equipment slot it points to.
// Only check standard worn layers. Inventory icons use a different atlas.
function missingArmor(path: string, toBedrock: boolean, { java, babies, folders }: MobVersions) {
  if (toBedrock) {
    if (babies || java.packFormat < 69) return false;
    if (/^assets\/minecraft\/textures\/entity\/equipment\/humanoid(?:_leggings)?\/copper\.png$/.test(path)) return true;
    return folders && /^assets\/minecraft\/textures\/entity\/equipment\/humanoid_baby\/(?:chainmail|copper|diamond|gold|iron|leather(?:_overlay)?|netherite|turtle_scute)\.png$/.test(path);
  }
  if (!path.startsWith('textures/models/armor/')) return false;
  const name = path.slice('textures/models/armor/'.length);
  if (name === 'elytra.png') return java.packFormat < 2;
  if (name === 'turtle_1.png') return java.packFormat < 4;
  if (/^netherite_[12]\.png$/.test(name)) return java.packFormat < 6 && java.id !== '1.16.0';
  if (/^copper_[12]\.png$/.test(name)) return babies && java.packFormat < 69;
  return babies && !folders && /^(?:chainmail|copper|diamond|gold|iron|leather|netherite|turtle_scute)_baby\.png$/.test(name);
}

// A pack overriding the model keeps its existing routing and original pixel layout.
export function createVanillaReferences(
  toBedrock: boolean,
  entries: Iterable<[string, Uint8Array]>,
  bindings: { identifiers: Set<string>; textures: Set<string> },
  includeCurrent: boolean,
  versions: MobVersions | undefined,
) {
  const overridden = new Set<string>();
  const present = new Set<string>();
  const tga = new Set<string>();
  const slime = (toBedrock ? java : 'textures/') + 'entity/slime/slime.png';
  let canonicalSlime = false;
  for (const id of bindings.identifiers) {
    const mob = id.replace(/^minecraft:/, '').replace(/(?:_baby|_v2)?[0-9]*$/, '');
    overridden.add(mob);
    if (mob === 'dragon') overridden.add('ender_dragon');
    if (mob === 'trader_llama') overridden.add('llama');
    if (mob === 'zombie_nautilus') overridden.add('nautilus');
    if (/^(?:zombie_pigman|zombie_piglin|zombified_piglin)$/.test(mob)) overridden.add('piglin');
    if (/^(?:horse|mule|donkey|skeleton_horse|zombie_horse)$/.test(mob)) overridden.add('mount');
    if (/^(?:bat|blaze|mooshroom|villager)$/.test(mob)) overridden.add(mob);
    if (/^(?:minecraft:)?horse(?:_armor)?[0-9]*$/i.test(id)) overridden.add('horse');
    if (/^(?:minecraft:)?(?:sea_)?turtle(?:_baby)?[0-9]*$/i.test(id)) overridden.add('turtle');
    if (/^(?:minecraft:)?cow(?:$|[0-9]|_temperate)/i.test(id)) overridden.add('cow');
    if (/^(?:minecraft:)?turtle_(?:helmet|scute)(?:$|[.0-9])/i.test(id)) overridden.add('helmet');
  }
  const pigBodyPath = versions && !versions.babies ? (toBedrock
    ? java + 'entity/pig/' + (versions.folders ? 'pig_temperate' : versions.java.packFormat >= 55 ? 'temperate_pig' : 'pig') + '.png'
    : 'textures/entity/pig/pig.png') : undefined;
  const legacyWolf = versions?.bedrock === '1.20.0' || versions?.bedrock === '1.20.50';
  const wolfPath = 'textures/entity/wolf/wolf.png';
  const stateBases = new Map<string, Uint8Array>();
  let wolfBody: Uint8Array | undefined;
  let pigBody: Uint8Array | undefined;
  for (const [path, bytes] of entries) {
    if (/^(?:assets\/minecraft\/)?textures\/entity\/.+\.(?:png|tga)$/i.test(path)) {
      const png = path.toLowerCase().replace(/\.tga$/, '.png');
      if (!toBedrock && /^textures\/entity\/(?:cat|strider)\//.test(png) && (!stateBases.has(png) || /\.tga$/i.test(path))) {
        stateBases.set(png, bytes);
      }
      if (png === pigBodyPath && (toBedrock ? /\.png$/i.test(path) : !pigBody || /\.tga$/i.test(path))) pigBody = bytes;
      if (legacyWolf && !toBedrock && png === wolfPath && (!wolfBody || /\.tga$/i.test(path))) wolfBody = bytes;
      present.add(png);
      if (path === slime) canonicalSlime = true;
      if (/\.tga$/i.test(path)) tga.add(png);
    }
    if (toBedrock) {
      const item = /^assets\/minecraft\/equipment\/([a-z_]+)\.json$/i.exec(path)?.[1] ??
        (versions?.java.id === '1.21.2' && path === 'assets/minecraft/models/equipment/turtle_scute.json' ? 'turtle_scute' : undefined);
      if (item === 'leather' && versions && !usesStandardLayer(bytes, 'horse_body', item, versions.java.packFormat >= 75)) {
        overridden.add('horse_leather');
      }
      if (item === 'saddle') {
        for (const type of ['nautilus', 'pig', 'strider', 'camel', 'camel_husk', 'horse', 'mule', 'donkey', 'skeleton_horse', 'zombie_horse']) {
          if (!usesStandardLayer(bytes, type + '_saddle', 'saddle')) overridden.add(type);
        }
      }
      if (item?.endsWith('_carpet') || item?.startsWith('trader_llama')) {
        if (!usesStandardLayer(bytes, 'llama_body', item.replace(/_carpet$/, ''))) overridden.add('llama');
      }
      if (item && metals.includes(item) && !usesStandardLayer(bytes, 'nautilus_body', item)) overridden.add('nautilus');
      if (item === 'turtle_scute' && !usesStandardLayer(bytes, 'humanoid', item)) overridden.add('helmet');
      if (item && metals.includes(item) && !usesStandardLayer(bytes, 'horse_body', item)) overridden.add(item);
    } else if (/^(?:models|render_controllers)\/.+\.json$/i.test(path)) {
      const text = strFromU8(bytes);
      if (path === 'render_controllers/zombie.v2.render_controllers.json' ||
          /"controller\.render\.zombie\.v2"/i.test(text)) overridden.add('frostbite');
      for (const match of text.matchAll(/"(?:geometry|controller\.render)\.([a-z0-9_]+)/gi)) {
        const name = match[1].toLowerCase().replace(/_v\d+$/, '');
        overridden.add(name);
        if (/^villager_v\d+_/.test(name)) overridden.add('villager');
        if (/^zombie_villager_v\d+_/.test(name) || name === 'villagerzombie' || name === 'zombie') overridden.add('zombie_villager');
        if (name === 'zombie') overridden.add('drowned');
        if (name === 'dragon') overridden.add('ender_dragon');
        if (name === 'spider') overridden.add('cave_spider');
        if (name === 'saddle') overridden.add('pig');
        if (name === 'nautilus_saddle' || name === 'nautilus_armor') overridden.add('nautilus');
        if (name === 'skeleton' || name === 'bogged_clothes') overridden.add('bogged');
        if (name === 'lavaslime') overridden.add('magma_cube');
        if (name === 'polarbear') overridden.add('polar_bear');
        if (name === 'snowgolem') overridden.add('snow_golem');
        if (name === 'squid') overridden.add('glow_squid');
        if (name === 'villager') overridden.add('wandering_trader');
      }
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
    if (!includeCurrent && !(pair.role === 'helmet' && versions && versions.java.packFormat >= 42)) continue;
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
    const legacyHorse = role === 'mount' && versions && versions.java.packFormat < 4;
    if (!includeCurrent && !(role === 'mount' && versions && versions.java.packFormat < 55)) continue;
    if (toBedrock && ((role === 'mount' && !legacyHorse) || role === 'villager')) continue;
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
    if (legacyHorse && !custom) {
      references.set(source, { target, width: 64, height: 64, custom, shift: 0,
        blocked: 'Horse models before Java 1.13 use a different texture layout' });
      if (!toBedrock && previous) {
        // A pack can still contain the horse_v1 128x128 skin alongside horse2.
        // The zombie horse under that old name changed to 64x64 in BE 1.26.50.
        references.set(previous, { target, model: role, width: 128, height: 128, custom, shift: 0,
          blocked: versions.babies && je === 'horse/horse_zombie'
            ? 'This Bedrock zombie horse no longer has the Java 1.12 horse layout' : undefined });
      }
      continue;
    }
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
        references.set(previous, custom ? { ...ref, target: original } : { ...ref, blocked: 'Inactive model sheet. Expected ' + source });
      }
    }
    if (custom) continue;
    // A generic copy with the destination's spelling can otherwise win the
    // ZIP sort, overwrite the material, or write both blaze.png and blaze.tga.
    const alias = toBedrock ? 'assets/minecraft/' + target : target.slice('assets/minecraft/'.length);
    if (present.has(source) && alias !== source && !bindings.textures.has(alias.slice(0, -4)) &&
        getTargetContext(alias, direction) === target) {
      references.set(alias, { ...ref, blocked: 'Inactive model sheet. Expected ' + source });
    }
  }
  if (versions) visitMobSheets(versions, toBedrock, (model, je, be, width, height, material, old, blocked) => {
    const j = je && java + 'entity/' + je + '.png';
    const b = be && 'textures/entity/' + be + '.png';
    const source = toBedrock ? j : b;
    if (!source) return;
    const destination = toBedrock ? b : j;
    const direction = toBedrock ? 'java-to-bedrock' : 'bedrock-to-java';
    const spider = model === 'spider' || model === 'cave_spider';
    const alternate = material === 'tame-cat' ? b?.replace(/(_baby)?\.png$/, '_tame$1.tga')
      : material === 'worn-strider' ? b?.replace(/\.png$/, '_saddled.png') : undefined;
    const state = alternate?.replace(/\.tga$/, '.png');
    const tack = material === 'tack';
    const combinedPig = material === 'saddled-pig';
    const legacyCollar = material === 'collar' && legacyWolf;
    const companion = tack ? java + 'entity/equipment/' + model + '_saddle/saddle.png'
      : material === 'tame-cat' ? java + 'entity/cat/cat_collar' + (width === 32 ? '_baby' : '') + '.png'
      : material === 'worn-strider' ? java + 'entity/' + (versions.java.packFormat >= 55 ? 'equipment/strider_saddle/saddle.png' : 'strider/strider_saddle.png')
      : combinedPig ? pigBodyPath
      : material === 'lamb' ? java + 'entity/sheep/sheep_wool_baby.png'
      : material === 'baby-drowned' ? java + 'entity/zombie/drowned_outer_layer_baby.png'
      : material === 'frostbite' ? java + 'entity/zombie/frostbite_outer_layer.png'
      : material === 'horse-leather' && j ? j.replace('.png', '_overlay.png')
      : material === 'collar' ? java + 'entity/wolf/wolf_collar' + (width === 32 ? '_baby' : '') + '.png'
      : spider ? java + 'entity/' + (versions.folders ? 'spider/' : '') + 'spider_eyes.png'
      : material === 'phantom' || material === 'eyes' || material === 'dragon' ? j?.replace('.png', '_eyes.png')
      : undefined;
    // A standalone adult coat already uses the normal Java alias rules,
    // including packs with non-vanilla dimensions. Only compose a pair.
    if (material === 'tame-cat' && width === 64 && state && companion &&
        !present.has(toBedrock ? companion : state)) return;
    const legacyTrim = material === 'horse-leather' && versions.java.packFormat < 75;
    const custom = overridden.has(model) || bindings.textures.has(source.slice(0, -4)) ||
      (!!state && bindings.textures.has(state.slice(0, -4))) ||
      (tack && !model.startsWith('camel') && overridden.has('mount')) ||
      (legacyCollar && !toBedrock && bindings.textures.has(wolfPath.slice(0, -4))) ||
      (model === 'horse' && !!be && overridden.has(be.split('horse_armor_').pop()!)) ||
      (material === 'horse-leather' && overridden.has('horse_leather')) ||
      !!((toBedrock || combinedPig) && companion && bindings.textures.has(companion.slice(0, -4)));
    if (custom) {
      const original = getTargetContext(source, direction);
      if (original) references.set(source, { model, width, height, custom, target: original, shift: 0 });
      return;
    }

    const target = destination && toBedrock && material && material !== 'frostbite' && material !== 'muzzle' && !combinedPig && !tack && !alternate ? destination.replace('.png', '.tga') : destination;
    const pig = model === 'pig' && (be === 'pig/pig' || be === 'pig/pig_v3' || be === 'saddle_v2' || combinedPig);
    const javaHeight = pig || material === 'muzzle' ? (versions.java.packFormat >= 55 ? 64 : 32)
      : material === 'magma' ? (versions.java.packFormat >= 46 ? 64 : 32) : height;
    const ref: VanillaReference = {
      model, width, height: toBedrock ? javaHeight : height, material, custom,
      target: target ?? source, companion, legacyCollar, alternate,
      baseSkin: combinedPig ? pigBody : legacyCollar && !toBedrock ? wolfBody : undefined,
      changeHeight: javaHeight !== height && !combinedPig,
      shift: be === 'sea_turtle' ? (toBedrock ? -1 : 1) : 0,
      swapSaddle: be === 'saddle_v2',
      legacyTrim, copyWing: model === 'ender_dragon' && toBedrock && versions.java.packFormat >= 5,
      shared: spider || material === 'collar' || tack || !!alternate,
      preferTga: !toBedrock && material !== 'muzzle' && (!!material || pig) && tga.has(source),
      blocked: blocked ?? (!target && source.endsWith('_baby.png')
        ? 'No separate baby ' + model + ' sheet in the selected target version'
        : !target ? 'No matching ' + model + ' sheet in the selected target version' : undefined),
    };
    if (state && !toBedrock && companion) {
      // Keep the ordinary image independent. Only the secondary skin
      // contributes to a shared Java collar or strider saddle.
      references.set(state, { ...ref, target: companion, preferTga: tga.has(state), baseSkin: stateBases.get(source) });
      references.set(source, { ...ref, companion: undefined, alternate: undefined, material: undefined });
    } else references.set(source, ref);
    if (companion && toBedrock && !combinedPig) {
      references.set(companion, { ...ref, blocked: model + ' layer requires its matching body and cannot use separate PBR maps' });
    }
    const inactive = { ...ref, blocked: 'Inactive model sheet. Expected ' + source };
    if (!toBedrock && old && !bindings.textures.has('textures/entity/' + old)) {
      const prior = 'textures/entity/' + old + '.png';
      if (destination && material === 'muzzle') {
        references.set(prior, { ...ref, material: undefined, height: 32, changeHeight: false });
        if (present.has(prior)) ref.blocked = 'Matching flat cow skin already present: ' + prior;
        return;
      }
      references.set(prior, inactive);
    }
    if (!destination || !present.has(source)) return;
    const alias = toBedrock ? 'assets/minecraft/' + destination : destination.slice('assets/minecraft/'.length);
    if (alias !== source && present.has(alias) && !bindings.textures.has(alias.slice(0, -4)) &&
        getTargetContext(alias, direction) === destination) references.set(alias, inactive);
  });
  return (path: string, pbr = false) => {
    const source = path.toLowerCase().replace(/\.tga$/, '.png');
    const ref = references.get(source);
    if (!ref && versions && missingArmor(source, toBedrock, versions) &&
        !overridden.has('helmet') && !bindings.textures.has(source.slice(0, -4))) {
      return { target: source, width: 64, height: 32, custom: false, shift: 0,
        blocked: 'No matching worn equipment layer in the selected target version' } as VanillaReference;
    }
    if (ref?.model === 'slime' && !ref.custom && canonicalSlime && source === slime && path !== slime) {
      return { ...ref, blocked: 'Preferred exact slime PNG is present' };
    }
    if (versions && pbr && /\/entity\/sheep\/sheep(?:_fur|_wool(?:_undercoat)?)?\.png$/.test(source) &&
        !overridden.has('sheep') && !bindings.textures.has(source.slice(0, -4))) {
      return { target: source, width: 64, height: 32, shift: 0, custom: false,
        blocked: 'Sheep PBR requires the same skin and wool composition as the color atlas' } as VanillaReference;
    }
    if (pbr && !toBedrock && ref?.alternate && !ref.blocked) {
      return { ...ref, blocked: 'A separate PBR map for a baked secondary skin cannot be recovered' };
    }
    if (pbr && !ref?.blocked && (ref?.material === 'baby-drowned' || ref?.material === 'frostbite' || ref?.material === 'horse-leather' || ref?.material === 'saddled-pig')) {
      return { ...ref, blocked: 'PBR maps cannot be reconstructed from the combined model layers' };
    }
    if (pbr && !ref?.blocked && ref?.material === 'lamb') {
      return { ...ref, blocked: 'Baby sheep PBR cannot be split across the combined wool and skin mask' };
    }
    return ref;
  };
}

export function alignVanillaSheet(bytes: Uint8Array, ref: VanillaReference, pbr?: 'normal' | 'specular'): Uint8Array | null {
  if (ref.custom) return bytes;
  const dims = getPngDimensions(bytes);
  if (!dims || dims.width % ref.width !== 0 || dims.height !== dims.width / ref.width * ref.height ||
      dims.width * dims.height > MAX_IMAGE_PIXELS) return null;
  if (!ref.copyWing && !ref.shift && !ref.swapSaddle && !ref.changeHeight && !ref.material &&
      ref.model !== 'blaze' && ref.model !== 'dolphin') return bytes;
  const sheet = decodePngToRgbaSync(bytes);
  if (!sheet) return null;
  if (ref.model === 'dolphin') return alignDolphin(sheet, ref.target.startsWith('textures/'), pbr === 'normal');
  if (ref.material === 'magma') return convertMagmaSheet(sheet, !!ref.changeHeight, ref.target.endsWith('.tga'), !!pbr);
  if (ref.material === 'muzzle') {
    // Both modern 6x3 fronts begin at (2,34). They cover the bottom
    // three rows of the 8x8 face at (6,6). All other old faces stay put.
    const { width, rgba } = sheet;
    const scale = width / 64;
    if (!pbr) {
      // Depth is two on Java and one on Bedrock. Refuse extra lower
      // artwork or a see-through front: there is no second layer on target.
      const depth = ref.target.startsWith('textures/') ? 2 : 1;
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
    return encodeRgbaToPngSync(width, width / 2, rgba.subarray(0, width * width * 2));
  }
  if (ref.copyWing) {
    copyDragonUnderside(sheet);
    return encodeRgbaToPngSync(sheet.width, sheet.height, sheet.rgba);
  }
  // The upper half carries the same seven head, body and leg boxes.
  // The extra lower box on Bedrock is sampled only by the saddle pass.
  if (ref.changeHeight && ref.height === 32) {
    if (sheet.width * sheet.width > MAX_IMAGE_PIXELS) return null;
    const expanded = new Uint8Array(sheet.rgba.length * 2);
    expanded.set(sheet.rgba);
    sheet.rgba = expanded;
    sheet.height *= 2;
  }
  if (ref.swapSaddle) {
    // Only the saddle uses the second 10×16×8 body box in geometry.pig.v3.
    // Exchange the two nets so the reverse operation preserves unused pixels.
    const scale = sheet.width / 64;
    for (let y = 8 * scale; y < 32 * scale; y++) {
      const cap = y < 16 * scale;
      const start = (y * sheet.width + (cap ? 36 : 28) * scale) * 4;
      const end = start + (cap ? 20 : 36) * scale * 4;
      const next = start + 24 * scale * sheet.width * 4;
      const row = sheet.rgba.slice(start, end);
      sheet.rgba.copyWithin(start, next, next + row.length);
      sheet.rgba.set(row, next);
    }
  }
  if (ref.changeHeight && ref.height === 64) {
    if (!pbr && hasPigOverlay(sheet)) return null;
    sheet.rgba = sheet.rgba.subarray(0, sheet.rgba.length / 2);
    sheet.height /= 2;
  }
  if (ref.swapSaddle || ref.changeHeight) return encodeRgbaToPngSync(sheet.width, sheet.height, sheet.rgba);
  if (ref.material === 'tga') return ref.target.endsWith('.tga') ? encodeRgbaToTgaSync(sheet.width, sheet.height, sheet.rgba) : bytes;
  if (ref.model === 'blaze' || ref.material === 'glow' || ref.material === 'charge') {
    // Emissive values are material codes on Bedrock color sheets, never on the PBR maps.
    const toBedrock = ref.target.endsWith('.tga');
    const scale = sheet.width / ref.width;
    const encoded: (boolean | undefined)[] = [];
    for (let i = 3; i < sheet.rgba.length; i += 4) {
      const alpha = sheet.rgba[i];
      if (!alpha) continue;
      const pixel = (i - 3) / 4;
      const x = Math.floor((pixel % sheet.width) / scale);
      const y = Math.floor(pixel / sheet.width / scale);
      const code = ref.material === 'charge' ? chargeAlpha(x, y) : 90;
      if (code === 255) {
        if (alpha !== 255) return null;
        continue;
      }
      if (alpha !== 255 && (toBedrock || alpha !== code)) return null;
      // controller.render.blaze selects separate head and rod materials.
      const region = ref.model === 'blaze' && y >= 16 ? 1 : 0;
      if (encoded[region] !== undefined && encoded[region] !== (alpha !== 255)) return null;
      encoded[region] = alpha !== 255;
      sheet.rgba[i] = toBedrock ? code : 255;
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
