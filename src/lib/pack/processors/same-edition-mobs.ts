import { strFromU8, strToU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import type { BedrockSource } from '../pack-input';
import { BEDROCK_VERSIONS, JAVA_VERSIONS } from '../versions';
import { decodePngToRgbaSync, decodeTgaToRgba, encodeGrayscaleToPngSync, encodeRgbaToPngSync, encodeRgbaToTgaSync, getPngDimensions, MAX_IMAGE_PIXELS } from './image';
import { bedrockMobReleases, copyDragonUnderside, hasPigOverlay, pigSaddleFace, projectCowMuzzle } from './mob-sheets';
import type { planJavaEquipment } from './java-equipment';
import { getBedrockModelBindings, getJavaCemBindings } from './model-texture-scope';
import { projectLegacyHorse } from './legacy-horse';
import { extractBedrockGeometriesFromJson, isBedrockModelPath } from './models';
import { parseTextureSetJson } from './pbr';
import { bedrockMobSlots, javaMobSlots } from './same-edition-mob-paths';

type Change = { target: string; bytes?: Uint8Array; warning?: string; skip?: string; archive?: boolean };
type Entry = { path: string; stem: string; suffix: string; bytes: Uint8Array };
type Family = { from: string; to: string; files: Entry[]; transform?: 'magma' | 'wolf' | 'dragon' | 'muzzle' | 'pig' };

const missing = 'No compatible mob slot in the target version; original file kept';
const layout = 'Mob model or UV layout changed; original file kept for manual conversion';
const custom = 'Custom model or material reference; original files kept together';
const subpack = /^subpacks\/[^/]+\//;
const javaTexture = /^(assets\/minecraft\/textures\/)(entity\/|models\/armor\/)(.+?)((?:_[ns])?\.png(?:\.mcmeta)?)$/;
const bedrockTexture = /^((?:subpacks\/[^/]+\/)?textures\/)(entity\/|models\/armor\/)(.+?)((?:_(?:normal|heightmap|mers?))?\.(?:png|tga)|\.texture_set\.json)$/;

function stem(root: string, name: string) {
  return root + (name.startsWith('models/') ? name : 'entity/' + name);
}

export function isStaticMobMetadata(bytes: Uint8Array) {
  try {
    const meta = parseJsonc(strFromU8(bytes));
    return !!meta && typeof meta === 'object' && !Array.isArray(meta) && !('animation' in meta);
  } catch {
    return false;
  }
}

// Java 1.21.5 and Bedrock pig.v3 keep the same seven boxes in the top half.
// A separate Bedrock pass samples the saddle. Never flatten visible artwork.
function pigCanvas(files: Entry[], upgrade: boolean, changes: Map<string, Uint8Array>, archive?: Set<string>): boolean {
  let width = 0;
  try {
    for (const file of files) {
      const { path, bytes, suffix } = file;
      if (suffix === '.texture_set.json') continue;
      if (path.endsWith('.mcmeta')) {
        if (!isStaticMobMetadata(bytes)) return false;
        continue;
      }
      const image = readSheet(file, upgrade, width);
      if (!image) return false;
      width = image.width;
      const half = width * width * 2;
      if (!upgrade && image.rgba.subarray(half).some(value => value !== 0)) {
        // Keep padding and unused PBR channels recoverable. A visible lower
        // layer on the base skin would occupy a face missing from the old pig.
        if (!archive || (!suffix.startsWith('_') && hasPigOverlay(image))) return false;
        archive.add(path);
      }
      const rgba = upgrade ? new Uint8Array(half * 2) : image.rgba.subarray(0, half);
      if (upgrade) rgba.set(image.rgba);
      const encode = suffix.endsWith('.tga') ? encodeRgbaToTgaSync : encodeRgbaToPngSync;
      changes.set(path, encode(width, upgrade ? width : width / 2, rgba));
    }
    return width !== 0;
  } catch {
    return false;
  }
}

// Legacy pale wolves encode both air and undyed fur as 0. Only the matching
// ordinary skin supplies coverage. Keep the actual collar and all RGB intact.
function paleWolf(bytes: Uint8Array, skin: Uint8Array, upgrade: boolean) {
  const size = getPngDimensions(skin);
  if (!size || size.width % 64 || size.height * 2 !== size.width || size.width * size.height > MAX_IMAGE_PIXELS ||
      skin[24] > 8 || bytes.length < 18 || bytes[16] !== 32 || (bytes[17] & 15) !== 8 ||
      (bytes[12] | bytes[13] << 8) !== size.width || (bytes[14] | bytes[15] << 8) !== size.height) return;
  const base = decodePngToRgbaSync(skin);
  const tame = decodeTgaToRgba(bytes);
  if (!base || !tame || base.width !== tame.width || base.height !== tame.height) return;
  let collar = false, fur = false;
  for (let i = 3; i < tame.rgba.length; i += 4) {
    const coverage = base.rgba[i], alpha = tame.rgba[i];
    if (!coverage && !alpha) continue;
    if (coverage !== 255) return;
    if (alpha === 255) collar = true;
    else if (alpha === (upgrade ? 0 : 4)) {
      tame.rgba[i] = upgrade ? 4 : 0;
      fur = true;
    } else return;
  }
  if (collar && fur) return encodeRgbaToTgaSync(tame.width, tame.height, tame.rgba);
}

// JE 1.15 stopped sampling the second 56×112 region. An old independent
// underside cannot be shown on one plane. A LabPBR alpha is data, not opacity.
function dragonWings(files: Entry[], downgrade: boolean, changes: Map<string, Uint8Array>) {
  const independent = 'Dragon wing underside contains independent data; original sheets kept for manual mapping';
  let width = 0;
  try {
    for (const { path, bytes } of files) {
      if (path.endsWith('.mcmeta')) {
        if (!isStaticMobMetadata(bytes)) return layout;
        continue;
      }
      const size = getPngDimensions(bytes);
      if (!size || size.width % 256 || size.width !== size.height || (width && size.width !== width) || bytes[24] > 8) return layout;
      const image = decodePngToRgbaSync(bytes);
      if (!image || image.width !== size.width || image.height !== size.height) return layout;
      width = image.width;
      const scale = width / 256, span = 56 * scale;
      const pixels = new Uint32Array(image.rgba.buffer, image.rgba.byteOffset, width * width);
      // Some Java death effects clear the alpha but leave white RGB under it.
      const death = path.endsWith('/dragon_exploding.png');
      let same = true, empty = true;
      for (let y = 88 * scale; y < 200 * scale; y++) {
        for (let i = y * width; i < y * width + span; i++) {
          if (pixels[i] !== pixels[i + span]) same = false;
          if (empty && pixels[i + span]) {
            const p = (i + span) * 4;
            empty = death && !image.rgba[p + 3] && image.rgba[p] === 255 &&
              image.rgba[p + 1] === 255 && image.rgba[p + 2] === 255;
          }
        }
      }
      if (same) continue;
      if (!downgrade || !empty) return independent;
      copyDragonUnderside(image);
      changes.set(path, encodeRgbaToPngSync(width, width, image.rgba));
    }
  } catch {
    return layout;
  }
}

function sheetSize({ bytes, suffix }: Entry) {
  return suffix.endsWith('.tga') && bytes.length >= 18
    ? { width: bytes[12] | bytes[13] << 8, height: bytes[14] | bytes[15] << 8 }
    : getPngDimensions(bytes);
}

function readSheet(file: Entry, upgrade: boolean, width: number) {
  const { bytes, suffix } = file;
  const tga = suffix.endsWith('.tga');
  const size = sheetSize(file);
  if (!size || !size.width || (width && width !== size.width) || size.width % 64 || size.width ** 2 > MAX_IMAGE_PIXELS ||
      size.height !== (upgrade ? size.width / 2 : size.width) || (!tga && bytes[24] > 8)) return null;
  const image = tga ? decodeTgaToRgba(bytes) : decodePngToRgbaSync(bytes);
  return image && image.width === size.width && image.height === size.height ? image : null;
}

function remapSheet(file: Entry, upgrade: boolean, width: number, muzzleDepth?: 1 | 2, channels?: 'reduce' | 'rgb') {
  const { suffix } = file;
  const tga = suffix.endsWith('.tga');
  const image = readSheet(file, upgrade, width);
  if (!image) return null;
  let ignoredAlpha = false;
  const encode = (pixels: Uint8Array, height: number) => {
    if (suffix.startsWith('_heightmap')) {
      // A four-channel PNG is not a valid heightmap, even when R = G = B.
      if (tga || file.bytes[25] !== 0) return null;
      const gray = new Uint8Array(pixels.length / 4);
      for (let p = 0; p < gray.length; p++) gray[p] = pixels[p * 4];
      return { width: image.width, bytes: encodeGrayscaleToPngSync(image.width, height, gray) };
    }
    return { width: image.width, ignoredAlpha, bytes: (tga ? encodeRgbaToTgaSync : encodeRgbaToPngSync)(image.width, height, pixels) };
  };
  if (channels === 'reduce') {
    if (tga ? file.bytes[16] !== 32 : file.bytes[25] !== 6) return null;
    // A tie selects subsurface. Resolve this before comparing shared magma
    // texels: MER reads only RGB. The source MERS is archived separately.
    const pixels = image.rgba;
    for (let p = 0; p < pixels.length; p += 4) {
      if (pixels[p] <= pixels[p + 3]) pixels[p] = 0;
      if (!muzzleDepth) pixels[p + 3] = 255;
    }
  }
  if (muzzleDepth) {
    const pixels = projectCowMuzzle(image, muzzleDepth, suffix.startsWith('_'));
    return pixels && encode(pixels, image.width / 2);
  }
  // The same nine unmirrored magma boxes are used across JE 1.21.4 and BE 1.21.50.
  // Old caps overlap; all samples targeting the same texel must agree, including materials.
  const scale = image.width / 64;
  const height = (upgrade ? 64 : 32) * scale;
  const src = new Uint32Array(image.rgba.buffer, image.rgba.byteOffset, image.width * image.height);
  const out = new Uint32Array(image.width * height);
  const rgba = new Uint8Array(out.buffer);
  const written = upgrade ? null : new Uint8Array(out.length);
  for (let layer = 0; layer <= 8; layer++) {
    const core = layer === 8;
    const [u, v] = core ? [0, 16] : layer === 2 || layer === 3 ? [24, layer === 2 ? 10 : 19] : [0, layer];
    const [x, y] = core ? [24, 40] : [layer < 4 ? 0 : 32, 9 * (layer % 4)];
    const side = (core ? 4 : 8) * scale;
    const rows = side + (core ? 4 : 1) * scale;
    for (let row = 0; row < rows; row++) {
      // Two cap faces above the continuous four-face side strip.
      const margin = row < side ? side : 0;
      for (let col = margin; col < 4 * side - margin; col++) {
        const oldIndex = (v * scale + row) * image.width + u * scale + col;
        const modernIndex = (y * scale + row) * image.width + x * scale + col;
        const index = upgrade ? modernIndex : oldIndex;
        const pixel = src[upgrade ? oldIndex : modernIndex];
        if (written?.[index] && out[index] !== pixel) {
          // Normal and MER are RGB. Color and undeclared maps still need RGBA.
          const a = index * 4, b = modernIndex * 4;
          if (channels !== 'rgb' || rgba[a] !== image.rgba[b] || rgba[a + 1] !== image.rgba[b + 1] ||
              rgba[a + 2] !== image.rgba[b + 2]) return 'shared';
          ignoredAlpha = true;
          continue;
        }
        if (written) written[index] = 1;
        out[index] = pixel;
      }
    }
  }
  return encode(rgba, height);
}

function modelReferences(raw: string) {
  if (!raw.includes('\\u')) return raw;
  try {
    return JSON.stringify(parseJsonc(raw));
  } catch {
    return null;
  }
}

// The legacy 64×64 geometry body, its bones, render controller and animation
// bindings are identical in 1.21.50 and 1.26.50–70. Only a standalone override
// can follow the new ID. null means a custom dependency blocks the whole move.
function magmaOverride(models: [string, Uint8Array][], upgrade: boolean, compatible: boolean) {
  const old = 'models/entity/magma_cube.geo.json';
  const next = 'models/entity/magma_cube_v2.geo.json';
  const id = upgrade ? 'geometry.lavaslime' : 'geometry.magma_cube_v2';
  const targetId = upgrade ? 'geometry.magma_cube_v2' : 'geometry.lavaslime';
  let result: { path: string; change: Change } | undefined;
  for (const [path, bytes] of models) {
    const raw = strFromU8(bytes);
    const refs = modelReferences(raw);
    if (refs === null) return null;
    if (!/\/magma_cube(?:_v2)?\.geo\.json$/i.test(path) && !/geometry\.(?:lavaslime|magma_cube_v2)/i.test(refs)) continue;
    if (!compatible || path !== (upgrade ? old : next) || result) return null;
    const [geo, other] = extractBedrockGeometriesFromJson(raw);
    if (!geo || other || geo.identifier !== id || geo.explicitTextureWidth !== 64 || geo.explicitTextureHeight !== 64 ||
        !geo.bones.length || geo.bones.some(b => typeof b?.name !== 'string') ||
        refs.match(/geometry\./gi)?.length !== 1 || !raw.includes('"' + id + '"') || raw.includes('\uFFFD')) return null;
    result = { path, change: { target: upgrade ? next : old, bytes: strToU8(raw.replace(id, targetId)) } };
  }
  return result;
}

// In the old controller the mounted texture replaces all seven boxes.
// The new controller draws an inflated body 24 texels below the first net.
// Work out coverage from color once, never from the alpha of a material channel.
function pigSaddleCanvas(files: Entry[], skin: Entry[], upgrade: boolean, changes: Map<string, Uint8Array>) {
  const mismatch = 'Pig saddle requires a matching body, resolution and material channels; originals kept';
  const extent = 'Pig saddle has translucent or independent artwork outside the opaque body mask; originals kept';
  const role = (f: Entry) => f.suffix.replace(/\.(?:png|tga)$/, '');
  const body = new Map(skin.map(f => [role(f), f]));
  if (files.length !== skin.length || files.some(f => !body.has(role(f)))) return mismatch;
  try {
    const mounted = files.find(f => !role(f));
    if (!mounted) return mismatch;
    const image = readSheet(mounted, upgrade, 0);
    if (!image) return mismatch;
    const w = image.width, scale = w / 64, offset = w * 24 * scale;
    const half = w * w / 2;
    const mask = new Uint8Array(half);
    let found = false;
    for (const file of [mounted, ...files.filter(f => f !== mounted)]) {
      const kind = role(file), base = body.get(kind)!;
      if (kind === '.texture_set.json') {
        // A uniform channel cannot be layered like the two matching rasters.
        for (const f of [file, base]) {
          const data = parseJsonc(strFromU8(f.bytes)) as Record<string, Record<string, unknown>>;
          const set = data['minecraft:texture_set'];
          if (Object.keys(set).length !== body.size - 1 || ('normal' in set && 'heightmap' in set) ||
              ('metalness_emissive_roughness' in set && 'metalness_emissive_roughness_subsurface' in set)) return mismatch;
          for (const [key, ref] of Object.entries(set)) {
            if (key === 'color') continue; // validated by material()
            const channel = key === 'metalness_emissive_roughness' ? 'mer'
              : key === 'metalness_emissive_roughness_subsurface' ? 'mers'
              : key === 'normal' || key === 'heightmap' ? key : undefined;
            if (!channel || typeof ref !== 'string' || !body.has('_' + channel) ||
                !ref.replace(/\.(png|tga)$/, '').endsWith('_' + channel)) return mismatch;
          }
        }
        continue;
      }
      const layer = file === mounted ? image : readSheet(file, upgrade, w);
      const source = readSheet(base, upgrade, w);
      if (!layer || !source) return mismatch;
      const out = upgrade ? new Uint8Array(w * w * 4) : source.rgba.slice(0, half * 4);
      if (!kind) {
        for (let i = 0; i < layer.rgba.length / 4; i++) {
          const p = i * 4, a = layer.rgba[p + 3];
          const cell = upgrade ? i : i - offset;
          const b = source.rgba[cell * 4 + 3];
          if (upgrade ? a === b && (!a || (layer.rgba[p] === source.rgba[p] &&
              layer.rgba[p + 1] === source.rgba[p + 1] && layer.rgba[p + 2] === source.rgba[p + 2])) : !a) continue;
          if (a !== 255 || b !== 255 || !pigSaddleFace(cell % w, Math.floor(cell / w), scale)) return extent;
          mask[cell] = 1;
          found = true;
        }
        if (!found) return 'No separate visible pig saddle pixels could be identified; originals kept';
      }
      for (let i = 0; i < half; i++) {
        if (!mask[i]) continue;
        const p = (upgrade ? i : i + offset) * 4;
        out.set(layer.rgba.subarray(p, p + 4), (upgrade ? i + offset : i) * 4);
      }
      const encode = file.suffix.endsWith('.tga') ? encodeRgbaToTgaSync : encodeRgbaToPngSync;
      changes.set(file.path, encode(w, upgrade ? w : w / 2, out));
    }
  } catch {
    return mismatch;
  }
}

function readMaterial(path: string, bytes: Uint8Array, shared: Set<string>) {
  const data = parseTextureSetJson(strFromU8(bytes));
  if (!data || (!data.color && !data.colorUniform)) return null;
  const owner = path.slice(0, -'.texture_set.json'.length);
  for (const value of [data.color, data.normal, data.mer, data.heightmap]) {
    if (!value) continue;
    const absolute = value.startsWith('textures/')
      ? (path.match(subpack)?.[0] ?? '') + value : path.slice(0, path.lastIndexOf('/') + 1) + value;
    const name = absolute.replace(/_(?:normal|heightmap|mers?)$/, '');
    if (owner !== name) shared.add(name);
  }
  return data;
}

function material(bytes: Uint8Array, from: string, to: string, remapUV: boolean, projected?: Entry[],
  targetFormat?: 'color' | 'mer' | 'mers', magmaMaps?: Map<string, string>) {
  try {
    const json = parseJsonc(strFromU8(bytes)) as { format_version?: string; 'minecraft:texture_set': Record<string, unknown> };
    const set = json?.['minecraft:texture_set'];
    if (!set || Array.isArray(set) || typeof set !== 'object') return null;
    if (projected && (typeof set.color !== 'string' || set.color.startsWith('#'))) return null;
    const old = from.replace(subpack, '');
    const next = to.replace(subpack, '');
    const before = old.slice(old.lastIndexOf('/') + 1);
    const after = next.slice(next.lastIndexOf('/') + 1);
    const mer = 'metalness_emissive_roughness', mers = mer + '_subsurface';
    const keys = ['color', 'normal', 'heightmap', mer, mers];
    if (targetFormat && (Object.keys(set).some(k => !keys.includes(k)) ||
        ('normal' in set && 'heightmap' in set) || (mer in set && mers in set) ||
        (mers in set && json.format_version !== '1.21.30') ||
        (json.format_version !== undefined && !['1.16.100', '1.21.30'].includes(json.format_version)))) return null;
    let changed = false;
    let reduceMap: string | undefined;
    const missing: string[] = [];
    const excluded: string[] = [];
    for (const key of keys) {
      if (magmaMaps && targetFormat === 'color' && key !== 'color') continue;
      const ref = set[key];
      if (targetFormat && key in set && (typeof ref !== 'string' || ref.startsWith('#'))) {
        // Uniform colors and normals cannot stand in for a projected skin.
        const channels = key === mer ? 3 : key === mers ? 4 : key === 'heightmap' ? 1 : 0;
        const values = channels === 1 ? [ref] : ref;
        if (!channels) return null;
        if (typeof ref === 'string') {
          if (ref.length !== 2 * channels + 1 || !/^#[\da-f]+$/i.test(ref)) return null;
        } else if (!Array.isArray(values) || values.length !== channels ||
            values.some(v => !Number.isInteger(v) || v < 0 || v > 255)) return null;
      }
      if (typeof ref !== 'string' || ref.startsWith('#')) continue;
      const name = ref.replace(/^\.\//, '').replace(/(?:_(?:normal|heightmap|mers?))?(?:\.(?:png|tga))?$/, '');
      if (projected) {
        // Require a unique color and never borrow channels from a different family.
        const local = ref.replace(/^\.\//, '').replace(/\.(png|tga)$/, '');
        const slot = local.startsWith('textures/') ? local : old.slice(0, -before.length) + local;
        if (targetFormat && key !== 'color' && (key === mers || key === mer
          ? slot !== old + '_mer' && slot !== old + '_mers' : slot !== old + '_' + key)) return null;
        const ext = ref.match(/\.(png|tga)$/)?.[0];
        // Resolve pack-relative references in the owning subpack, including textures/ paths.
        const peer = from.slice(0, -old.length) + slot;
        const peers = projected.filter(f => f.path === peer + '.png' || f.path === peer + '.tga');
        const channel = magmaMaps && key !== 'color';
        const selected = channel && ext ? peers.find(f => f.path.endsWith(ext)) : peers.length === 1 ? peers[0] : undefined;
        if (channel) {
          // A missing or ambiguous local channel cannot invalidate a unique color.
          for (const f of peers) if (f !== selected) excluded.push(f.path);
          if (!selected) {
            delete set[key];
            missing.push(key);
            changed = true;
            continue;
          }
        }
        if (!selected || (ext && !selected.path.endsWith(ext)) || (key === 'color') !== (slot === old)) return null;
        if (targetFormat === 'mer' && key === mers) reduceMap = selected.path;
        if (channel) magmaMaps.set(selected.path, reduceMap === selected.path ? mer : key);
      }
      if (name === old) set[key] = ref.replace(old, next);
      else if (name === before) set[key] = ref.replace(before, after);
      else if (remapUV || (!ref.startsWith('textures/') && old.slice(0, -before.length) !== next.slice(0, -after.length))) return null;
      if (ref !== set[key]) changed = true;
    }
    const dropSubsurface = targetFormat === 'mer' && mers in set;
    if (targetFormat === 'mer' && json.format_version === '1.21.30') {
      json.format_version = '1.16.100';
      changed = true;
      if (dropSubsurface) {
        const value = set[mers];
        if (reduceMap) set[mer] = value;
        else if (Array.isArray(value)) {
          const [metal, emissive, rough, subsurface] = value;
          set[mer] = [metal > subsurface ? metal : 0, emissive, rough];
        } else return null; // Keep ambiguous packed hex data intact.
        delete set[mers];
      }
    }
    return { bytes: changed ? strToU8(JSON.stringify(json, null, 2)) : bytes, reduceMap, dropSubsurface, missing, excluded, json };
  } catch {
    return null;
  }
}

// Java 1.21.2 stores equipment definitions under models/. The 26 base
// definitions are byte-identical in 1.21.4, but later layers are not readable
// by older engines. Keep a mixed or malformed model intact, never strip layers.
const equipmentLayers = new Map([
  ...['wolf_body', 'llama_body', 'horse_body', 'humanoid', 'humanoid_leggings', 'wings']
    .map(name => [name, '1.21.2'] as const),
  ...['camel', 'donkey', 'horse', 'mule', 'pig', 'skeleton_horse', 'strider', 'zombie_horse']
    .map(name => [name + '_saddle', '1.21.5'] as const),
  ['happy_ghast_body', '1.21.6'], ['nautilus_body', '1.21.11'], ['camel_husk_saddle', '1.21.11'],
  ['nautilus_saddle', '1.21.11'], ['humanoid_baby', '26.1.0'],
] as const);

function equipmentIssue(bytes: Uint8Array, oldest: number, rank: Map<string, number>) {
  const invalid = 'Invalid equipment definition; original file kept';
  try {
    const layers = (parseJsonc(strFromU8(bytes)) as { layers?: Record<string, unknown> })?.layers;
    if (!layers || typeof layers !== 'object' || Array.isArray(layers) || !Object.keys(layers).length) return invalid;
    for (const [slot, values] of Object.entries(layers)) {
      const since = equipmentLayers.get(slot);
      if (!since || oldest > rank.get(since)!) return missing;
      if (!Array.isArray(values) || !values.length || values.some(item =>
        typeof item?.texture !== 'string' || !item.texture)) return invalid;
    }
  } catch {
    return invalid;
  }
}

// Some public Bedrock releases only expose a spawn egg or a partial
// controller. File presence alone cannot establish that the slot is active.
function incompleteReference(id: string, name: string) {
  switch (id) {
    case '1.12.0':
    case '1.14.0':
    case '1.16.0':
      return /^(?:horse2\/|squid$|dragon\/dragon_eyes$)/.test(name) ||
        (id !== '1.16.0' && /^(?:npc\/|zombie\/drowned$)/.test(name)) ||
        (id === '1.12.0' && /^guardian(?:_elder)?$/.test(name)) ||
        (id !== '1.12.0' && name.startsWith('bee/')) ||
        (id === '1.16.0' && /^(?:piglin\/|pig\/pigzombie$|hoglin\/|zoglin\/|strider\/|models\/armor\/netherite_)/.test(name));
    case '1.20.0':
    case '1.20.50':
      return /^(?:iron_golem(?:\/|$)|dragon\/|polarbear$|snow_golem$|wither_boss\/)/.test(name) ||
        (id === '1.20.50' && /^bat(?:_v2)?$/.test(name));
    default:
      return false;
  }
}

// The 1.12.2 renderer opens these same paths for *different* faces or
// complete skins. No resizing or arbitrary choice of a village outfit.
function incompatibleLegacySkin(name: string, enabled: boolean) {
  if (name === 'illager/vex' || name === 'illager/vex_charging') {
    return { id: 'vex', reason: 'vex has different torso and wing UVs' };
  }
  if (name === 'villager/villager' || name === 'zombie_villager/zombie_villager') {
    return { id: name.split('/')[0], reason: 'villager needs a complete coat. Biome and profession layers cannot be selected automatically' };
  }
  if (enabled) {
    const tack = /^equipment\/(horse|donkey|mule|skeleton_horse|zombie_horse)_saddle\/saddle$/.exec(name);
    if (tack) return { id: tack[1], reason: 'horse saddle is part of the old skin, not a separate equipment layer' };
    if (/^equipment\/horse_body\/(?:iron|gold|diamond|leather|leather_overlay|copper|netherite)$/.test(name)) {
      return { id: 'horse', reason: 'horse armor needs its own legacy shape or has no corresponding material' };
    }
  }
  const adult = enabled ? name.replace(/_baby$/, '') : name;
  if (!/^horse\/(?:donkey|mule|horse_(?:skeleton|zombie|black|brown|chestnut|creamy|darkbrown|gray|white|markings_(?:blackdots|white|whitedots|whitefield)))$/.test(adult)) return;
  const role = adult.slice('horse/'.length);
  const id = role === 'horse_zombie' ? 'zombie_horse' : role === 'horse_skeleton' ? 'skeleton_horse'
    : role === 'donkey' || role === 'mule' ? role : 'horse';
  if (name !== adult) return { id, reason: 'horse foals share the adult texture in the old renderer' };
  return { id, reason: enabled ? 'horse sheet or metadata is not a verified static adult layout' : 'horse projection requires model Beta', equine: enabled };
}

/** Resolve the source slot while all color, model and material files still exist. */
export function planSameEditionMobs(edition: 'java' | 'bedrock', input: string | BedrockSource | undefined, target: string,
  entries: () => Iterable<[string, Uint8Array]>, enableModelConversion = false, equipment?: ReturnType<typeof planJavaEquipment>,
  spriteReferences?: ReadonlySet<string>) {
  const plan = new Map<string, Change>();
  const source = typeof input === 'string' ? input : input?.schemaId;
  const unlisted = typeof input === 'object' && input.unlisted;
  if (!source) return plan;
  const java = edition === 'java';
  const slots = java ? javaMobSlots : bedrockMobSlots;
  const versions = java ? JAVA_VERSIONS : BEDROCK_VERSIONS;
  const rank = new Map(versions.map((v, i) => [v.id, i]));
  const src = rank.get(source);
  const dst = rank.get(target);
  if (src === undefined || dst === undefined) return plan;
  const crosses = (id: string) => (src <= rank.get(id)!) !== (dst <= rank.get(id)!);
  const nearby = !java && [source, target].some(id => id === '1.17.0' || id === '1.26.71');
  const unverified = 'Exact Bedrock model reference unavailable; verify the target slot in game';
  const families = new Map<string, Family>();
  const legacyTarget = java && source === '26.4.0' && target === '1.12.2';
  const incompatible = new Map<string, { skin: string; id: string; reason: string; equine?: boolean; unbound?: boolean; bytes: Uint8Array }>();
  const lists = new Map<string, Uint8Array>();
  const models: [string, Uint8Array][] = [];
  // Only the cow head and magma sheet contracts include the five historical samples.
  const sheetRelease = (id: string) => bedrockMobReleases.includes(id) || ['1.12.0', '1.14.0', '1.16.0', '1.18.0', '1.19.0'].includes(id);
  const knownSheets = !java && !unlisted && sheetRelease(source) && sheetRelease(target);
  const olderMagmaMaterial = knownSheets && src < dst && crosses('1.17.0');
  const flattenCows = enableModelConversion && src < dst && (java || knownSheets) && crosses(java ? '1.21.5' : '1.26.50');
  const inactiveBrown = !java && !unlisted && source === '1.12.0';
  const brownBoundary = inactiveBrown || (enableModelConversion && knownSheets && target === '1.12.0');
  const cows = new Set<string>();
  let customCow = false;
  const pigBoundary = !java && crosses('1.26.50');
  let customPig = false;
  let customSaddle = false;
  let pigBody: Family | undefined;
  let pigSaddle: Family | undefined;
  const shared = new Set(equipment?.blocked);
  if ((legacyTarget || flattenCows) && spriteReferences) for (const path of spriteReferences) {
    if (path.startsWith(legacyTarget ? 'assets/minecraft/textures/entity/' : 'assets/minecraft/textures/entity/cow/')) shared.add(path.replace(/(?:_[ns])?\.png$/, ''));
  }
  if (equipment) for (const path of equipment.aliases.values()) shared.delete(path.slice(0, -4));
  const layerColors = new Set<string>();
  const invalidSets = new Set<string>();
  const wolfBoundary = !java && crosses('1.20.80');
  const wolfSkins = new Map<string, Uint8Array>();
  let customWolf = false;
  for (const [path, bytes] of entries()) {
    let activePath = path;
    if (equipment && path.includes('/textures/entity/equipment/')) {
      const color = path.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png');
      if (equipment.blocked.has(color.slice(0, -4))) {
        plan.set(path, { target: path, warning: custom });
        continue;
      }
      const role = equipment.aliases.get(color);
      if (role) activePath = role.slice(0, -4) + path.slice(color.length - 4);
    }
    const m = (java ? javaTexture : bedrockTexture).exec(activePath);
    // Equal ranks can still cross a material boundary (1.16.200 to 1.16.0).
    if (src === dst && !unlisted) {
      // Legacy armor normalization must not collapse two distinct names on a no-op.
      if (java && m) plan.set(path, { target: path });
      continue;
    }
    if ((!java && (flattenCows || brownBoundary) && !customCow) || (pigBoundary && enableModelConversion && !customPig)) {
      const local = path.replace(subpack, '');
      if (local !== path && local.startsWith('textures/entity/cow/')) customCow = true;
      if (local !== path && local.startsWith('textures/entity/pig/')) customPig = true;
      if (local !== path && local.startsWith('textures/entity/saddle_v2')) customSaddle = true;
      if (/^(?:models|entity|render_controllers|materials)\/.+\.(?:json|material)$/.test(local)) {
        const refs = modelReferences(strFromU8(bytes));
        customCow ||= !refs || /\/(?:cow|mooshroom)[._]/i.test(local) ||
          /"(?:geometry\.|controller\.render\.|minecraft:)?(?:cow|mooshroom)[._":]/i.test(refs);
        customSaddle ||= !refs || /\/saddle[._]/i.test(local) || /"controller\.render\.saddle[."]/i.test(refs);
        customPig ||= !refs || /\/pig[._]/i.test(local) ||
          /"(?:geometry\.|controller\.render\.|minecraft:)?pig[._":]/i.test(refs);
      }
    }
    if (wolfBoundary) {
      const local = path.replace(subpack, '');
      if (local === 'textures/entity/wolf/wolf.png') wolfSkins.set(path, bytes);
      if (local === 'textures/entity/wolf/wolf.tga') shared.add(path.slice(0, -4));
      if (local === 'entity/wolf.entity.json') customWolf = true;
      if (!customWolf && /^(?:models|render_controllers|materials)\/.+\.(?:json|material)$/.test(local)) {
        const refs = modelReferences(strFromU8(bytes));
        customWolf = !refs || /\/wolf[.]/i.test(local) || /"(?:geometry\.|controller\.render\.)?wolf[.":]/i.test(refs);
      }
    }
    if (!java && path.endsWith('.texture_set.json')) {
      const data = readMaterial(path, bytes, shared);
      if (!data) invalidSets.add(path);
      if (wolfBoundary && /\/wolf\/wolf(?:_tame)?\.texture_set\.json$/.test(path)) {
        const fullName = path.slice(0, -'.texture_set.json'.length);
        const owner = fullName.replace(subpack, '');
        const same = (ref?: string) => ref === owner || ref === owner.slice(owner.lastIndexOf('/') + 1);
        const expected = owner.endsWith('_tame') ? '.tga' : '.png';
        if (!same(data?.color) || same(data?.normal) || same(data?.mer) || same(data?.heightmap)) shared.add(fullName);
        else {
          // The generic PBR parser strips an explicit extension.
          const set = (parseJsonc(strFromU8(bytes)) as { 'minecraft:texture_set': { color: string } })['minecraft:texture_set'];
          if (/\.(png|tga)$/i.test(set.color) && !set.color.endsWith(expected)) shared.add(fullName);
        }
      }
      // The first selectable versions after 1.16.100 (texture sets) and
      // 1.21.30 (subsurface scattering) are 1.17.0 and 1.21.50 respectively.
      if (m && (dst > rank.get('1.17.0')! || (data?.hasSubsurface && dst > rank.get('1.21.50')!))) {
        plan.set(path, { target: path, warning: 'Target version does not support this texture set format' });
      }
    }
    if (!m) {
      const equipment = java && /^(assets\/[a-z0-9_.-]+\/)(models\/)?(equipment\/.+\.json)$/.exec(path);
      if (equipment && src <= rank.get('1.21.2')! && !!equipment[2] === (source === '1.21.2')) {
        const warning = equipmentIssue(bytes, Math.max(src, dst), rank);
        const next = equipment[1] + (target === '1.21.2' ? 'models/' : '') + equipment[3];
        if (warning) plan.set(path, { target: path, warning });
        else if (next !== path) {
          plan.set(path, { target: next });
          plan.set(next, { target: next, skip: 'Primary equipment definition for the source version is already present' });
        }
        continue;
      }
      const local = java ? path : path.replace(subpack, '');
      if (!java && local === 'textures/textures_list.json') lists.set(path, bytes);
      if (!java && isBedrockModelPath(local) && !/^models\/entity\//i.test(local)) {
        // A geometry under any models/ folder may inherit an entity ID.
        models.push([path, bytes]);
        continue;
      }
      if (java ? /^assets\/[^/]+\/(?:optifine|mcpatcher)\/cem\/.+\.j[ep]m$/i.test(path)
        : /^(?:entity|attachables|models\/entity|render_controllers)\/.+\.json$/i.test(local)) {
        models.push([path, bytes]);
        plan.set(path, { target: path, warning: 'Custom model kept; target version compatibility is unverified' });
      }
      continue;
    }
    const [, root, dir, file, suffix] = m;
    const name = dir === 'entity/' ? file : dir + file;
    if (subpack.test(root) && (suffix === '.png' || suffix === '.tga')) layerColors.add(stem(root, name));
    const legacy = legacyTarget && incompatibleLegacySkin(name, enableModelConversion);
    if (legacy) {
      incompatible.set(path, { skin: stem(root, name), bytes, ...legacy });
      continue;
    }
    const stages = slots.get(name);
    const from = stages?.findLast(([id]) => src <= rank.get(id)!)?.[1];
    const to = stages?.findLast(([id]) => dst <= rank.get(id)!)?.[1];
    if ((flattenCows || brownBoundary) && name.startsWith('cow/')) {
      // Only the active temperate adult and the two adult mooshroom
      // coats have a flat equivalent. Names can stay equal across the UV change.
      const key = stem(root, name);
      cows.add(key);
      let flat: string | undefined;
      if (java && from === name) {
        if (name === 'cow/temperate_cow' || name === 'cow/cow_temperate') flat = 'cow/cow';
        else if (/^cow\/(?:(?:red|brown)_mooshroom|mooshroom_(?:red|brown))$/.test(name)) flat = to;
      }
      if (!java && flattenCows && /^cow\/(?:cow|mooshroom|brown_mooshroom)_v2$/.test(name)) flat = name.slice(0, -3);
      if (brownBoundary && !flattenCows && (name === 'cow/brown_mooshroom' ||
          (name === 'cow/brown_mooshroom_v2' && inactiveBrown))) flat = name;
      if (flat) {
        const group: Family = families.get(key) ?? { from: key, to: stem(root, flat), files: [], transform: 'muzzle' };
        group.files.push({ path, stem: key, suffix, bytes });
        families.set(key, group);
        continue;
      }
    }
    if (enableModelConversion && !java && !knownSheets && /^cow\/(?:cow|mooshroom|brown_mooshroom)(?:_v2)?$/.test(name)) {
      plan.set(path, { target: path, warning: unverified });
      continue;
    }
    if (java && source === '1.8.0' && name === 'zombie/zombie_villager' && to) {
      plan.set(path, { target: path, warning: 'Both zombie villager paths exist in this Java release. Active skin unverified; original kept' });
      continue;
    }
    const saddle = pigBoundary && stages?.[0][1] === 'pig/pig_saddle';
    const pig = saddle || (pigBoundary && stages?.[0][1] === 'pig/pig');
    if (pig && (!enableModelConversion || nearby || unlisted)) {
      plan.set(path, { target: path, warning: enableModelConversion ? unverified : 'Pig UV conversion requires model Beta; original kept' });
      continue;
    }
    const changed = java
      ? (crosses('1.21.5') && /^cow\/(?:cow|mooshroom|(?:red|brown)_mooshroom|mooshroom_(?:red|brown)|(?:temperate_cow|cow_temperate))$/.test(name)) ||
        (crosses('1.13.0') && (name.startsWith('horse/') || name.startsWith('equipment/horse_body/'))) ||
        (crosses('1.14.0') && /^(?:villager\/villager|zombie_villager\/zombie_villager)$/.test(name)) ||
        (crosses('1.19.3') && /^illager\/vex(?:_charging)?$/.test(name)) ||
        (crosses('1.20.3') && (name === 'bat' || name === 'bat/bat'))
      : (crosses('1.26.50') && /^(?:cow\/(?:cow|mooshroom|brown_mooshroom)|rabbit\/(?:blackrabbit|brown|gold|salt|toast|white|white_splotched)|saddle)$/.test(name)) ||
        (crosses('1.20.0') && /^vex\/vex(?:_charging)?$/.test(name)) ||
        (crosses('1.26.50') && name === 'ghast/ghast_shooting') ||
        (crosses('1.20.50') && (name === 'bat' || name === 'bat_v2')) ||
        (crosses('1.16.0') && (name === 'pig/pigzombie' || name === 'piglin/zombie_piglin'));
    // An exact 26.4 source slot can be absent in 1.12.2. Keeping the
    // newer filename is not an active conversion. Respect CEM and shared
    // model references before isolating it like other incompatible skins.
    if (legacyTarget && !changed && from === name && !to) {
      incompatible.set(path, { skin: stem(root, name), bytes, id: name.split('/')[0],
        reason: 'has no known standard slot for this skin or layer', unbound: true });
      continue;
    }
    if (changed || (stages && from === name && !to)) {
      plan.set(path, { target: path, warning: changed ? layout : missing });
      continue;
    }
    if (!java && crosses('1.26.50') && /^cat\/(?:blackcat|red|siamese)$/.test(name)) {
      plan.set(path, { target: path, warning: missing });
      continue;
    }
    const transform = crosses(java ? '1.21.4' : '1.21.50') && (from === 'slime/magmacube' || from === 'slime/magmacube_v2') ? 'magma'
      : pig ? 'pig'
      : wolfBoundary && name === 'wolf/wolf_tame' ? 'wolf'
      : java && crosses('1.15.0') && /^enderdragon\/dragon(?:_eyes|_exploding)?$/.test(name) ? 'dragon' : undefined;
    if (!java && (incompleteReference(source, from ?? name) || incompleteReference(target, to ?? name) ||
        (nearby && (transform || from !== to)) ||
        (transform === 'wolf' && (!bedrockMobReleases.includes(source) || !bedrockMobReleases.includes(target))))) {
      plan.set(path, { target: path, warning: unverified });
      continue;
    }
    if (!from || !to || (from === to && !transform && !(olderMagmaMaterial && name === 'slime/magmacube'))) continue;
    if (java && stages?.[0][1] === 'cow/mooshroom' && name !== from && name !== to) {
      plan.set(path, { target: path, warning: 'Unused mooshroom alias for these Java versions; original kept' });
      continue;
    }
    const key = stem(root, from);
    if (saddle && subpack.test(path)) {
      plan.set(path, { target: path, warning: custom });
      continue;
    }
    const group: Family = (saddle ? pigSaddle : families.get(key)) ?? { from: key, to: stem(root, to), files: [], transform };
    group.files.push({ path, stem: stem(root, name), suffix, bytes });
    if (saddle) pigSaddle = group;
    else {
      if (pig && !subpack.test(path)) pigBody = group;
      families.set(key, group);
    }
  }
  // Validate the selected body and its companions first, regardless of ZIP order.
  if (pigSaddle) families.set(pigSaddle.from, pigSaddle);
  const magmaBoundary = !java && (crosses('1.21.50') || crosses('1.26.50') || olderMagmaMaterial);
  if (!families.size && !incompatible.size && !(magmaBoundary && models.length)) return plan;

  const bindings = java ? getJavaCemBindings(models) : getBedrockModelBindings(models);
  // A subpack can read the root in the absence of a local color, never a sibling.
  const rootReads = new Set<string>();
  if (!java) for (const ref of [...bindings.textures, ...shared]) {
    if (subpack.test(ref) && !layerColors.has(ref)) rootReads.add(ref.replace(subpack, ''));
  }
  const referenced = (key: string) => bindings.textures.has(key) || shared.has(key);
  const boundTexture = (path: string) => referenced(path) ||
    (subpack.test(path) ? referenced(path.replace(subpack, '')) : rootReads.has(path));
  for (const [path, { skin, id, reason, equine, unbound, bytes }] of incompatible) {
    const bound = bindings.textures.has(skin) || shared.has(skin) ||
      [...bindings.identifiers].some(name => {
        const model = name.replace(/\d+$/, '');
        return model === id || (unbound && skin.endsWith('/' + model));
      });
    if (bound) {
      plan.set(path, { target: path, warning: custom });
      continue;
    }
    if (unbound) {
      plan.set(path, { target: path, archive: true, skip: 'Java 1.12.2 ' + reason });
      continue;
    }
    const color = skin + '.png', meta = color + '.mcmeta';
    if (equine && path === color) {
      const settings = incompatible.get(meta);
      const projected = (!settings || isStaticMobMetadata(settings.bytes)) &&
        projectLegacyHorse(bytes, id === 'donkey' || id === 'mule', skin.includes('/horse_markings_'));
      if (projected) {
        const warning = 'Partial Java 1.12.2 horse projection. Jaw, leg and tail joints reuse adjacent skin edges. Original joint patterns, saddle and bags are not available from this projection.';
        plan.set(color, { target: color, bytes: projected, warning, archive: true });
        if (settings) plan.set(meta, { target: meta });
        continue;
      }
    }
    if (!plan.has(path)) plan.set(path, {
      target: path, archive: true,
      skip: 'Java 1.12.2 ' + reason + (equine && /_[ns]\.png/.test(path)
        ? '. Horse material needs its own orientation and layer conversion.'
        : '. Cannot bind the modern sheet. The underlying pack supplies this skin.'),
    });
  }
  let override = magmaBoundary
    ? magmaOverride(models, src > dst, enableModelConversion && !nearby && !olderMagmaMaterial && !crosses('1.21.50')) : undefined;
  if (bindings.identifiers.has('minecraft:magma_cube') ||
      (override && [...families.keys()].some(k => subpack.test(k) && k.includes('/slime/magmacube')))) override = null;
  const moves = new Map<string, string | null>();
  const hold = (path: string, skip: string) => {
    plan.set(path, { target: path, archive: true, skip });
    moves.set(path, null);
    if (/\.(png|tga)$/.test(path) && !moves.has(path.slice(0, -4))) moves.set(path.slice(0, -4), null);
  };
  const pigOriginals = new Set<string>();
  for (const { from, to, files, transform } of families.values()) {
    const magmaUV = transform === 'magma';
    const muzzle = transform === 'muzzle';
    const pig = transform === 'pig';
    const primary = files.filter(f => f.stem === from);
    const hasColor = primary.some(f => f.suffix === '.png' || f.suffix === '.tga');
    const protectedRef = [from, to, ...files.map(f => f.stem)].some(boundTexture);
    let warning = protectedRef ? custom : undefined;
    // A minimum alone cannot identify the active skin when both names exist.
    if (unlisted && primary.length !== files.length) warning = unverified;
    const changes = new Map<string, Uint8Array>();
    const magma = magmaBoundary && /\/slime\/magmacube(?:_v2)?$/.test(from);
    const magmaSheet = magma && knownSheets && (magmaUV || olderMagmaMaterial);
    const ambiguous = (entries = primary) => !hasColor ||
      new Set(entries.map(f => f.suffix.replace(/\.(?:png|tga)$/, ''))).size !== entries.length;
    const mounted = pigSaddle?.from === from;
    if (pig) {
      if (customPig || bindings.identifiers.has('minecraft:pig') || (mounted && customSaddle)) warning = custom;
      else if (!primary.length && !warning) {
        // The unused source name would silently become active in the destination.
        for (const { path } of files) hold(path, 'Inactive pig sheet or companion. Expected ' + from);
        continue;
      } else if (files.length !== primary.length && !warning) warning = 'Pig textures for both versions supplied; originals kept';
      else if (ambiguous()) warning ??= 'Missing or ambiguous pig texture or material; original files kept';
      else warning ??= plan.get(from + '.texture_set.json')?.warning;
    }
    if (muzzle) {
      // 1.12 has no brown slot. Neither a second encoding nor a geometry
      // file can make a dormant coat active. Respect actual texture consumers.
      if (inactiveBrown && !protectedRef) {
        for (const { path } of files) hold(path, 'Inactive brown mooshroom texture. Bedrock 1.12 only references the red coat');
        continue;
      }
      const model = from.includes('mooshroom') ? /^(?:mooshroom|mushroom_cow)\d*$/ : /^cow\d*$/;
      if (customCow || [...bindings.identifiers].some(id => model.test(id))) warning = custom;
      else if (to !== from && cows.has(to)) warning = 'Existing flat cow texture or companion takes priority; original files kept';
      else if (ambiguous()) warning = 'Missing or ambiguous cow texture or material; original files kept';
      if (!warning && target === '1.12.0' && to.endsWith('/cow/brown_mooshroom')) {
        for (const { path } of files) hold(path, 'Bedrock 1.12 has no separate brown mooshroom texture');
        continue;
      }
    }
    if (transform === 'wolf') {
      const body = from.slice(0, -'_tame'.length);
      const skin = wolfSkins.get(body + '.png');
      if (!enableModelConversion) warning = 'Wolf fur alpha conversion requires model Beta; originals kept';
      else if (customWolf || bindings.identifiers.has('minecraft:wolf') || bindings.identifiers.has('wolf') ||
          boundTexture(body)) warning = custom;
      for (const file of files) {
        if (file.suffix !== '.tga' && file.suffix !== '.png') continue;
        let bytes: Uint8Array | undefined;
        if (!warning && skin && file.suffix === '.tga') {
          try {
            bytes = paleWolf(file.bytes, skin, src > dst);
          } catch {
            // Preserve the original if a mask cannot be decoded losslessly.
          }
        }
        plan.set(file.path, { target: file.path, bytes, warning: warning ?? (bytes ? undefined
          : 'Wolf fur alpha needs a matching wolf.png and unambiguous wolf_tame.tga mask; original kept') });
      }
      continue;
    }
    if (!warning && transform === 'dragon') {
      if (!enableModelConversion) warning = 'Dragon wing conversion requires model Beta; originals kept';
      else if ([...bindings.identifiers].some(id => /^(?:ender_?)?dragon\d*$/.test(id))) warning = custom;
      else if (!hasColor) warning = 'Dragon wing color missing; original files kept';
      else warning = dragonWings(primary, src < dst, changes);
    }
    if (from.endsWith('/cow/mooshroom') || to.endsWith('/cow/mooshroom')) {
      if (java && [...bindings.identifiers].some(id => /^(?:mooshroom|mushroom_cow)\d*$/.test(id))) warning = custom;
    }
    if (!warning && java && crosses('1.21.5') &&
        (from.endsWith('/pig/pig') || to.endsWith('/pig/pig') || from.endsWith('/pig/pig_saddle') || to.endsWith('/pig/pig_saddle'))) {
      if (bindings.identifiers.has('pig') || bindings.identifiers.has('pig_saddle')) warning = custom;
      else if (!pigCanvas(primary, src > dst, changes)) warning = layout;
    }
    if (magma && override === null) warning = custom;
    if (java && magmaUV) {
      const customCube = protectedRef || [...bindings.identifiers].some(id => /^(?:magma_?cube|lava_?slime)\d*$/.test(id));
      if (customCube && (enableModelConversion || legacyTarget)) warning = custom;
      else if (!enableModelConversion) warning = 'Magma cube UV conversion requires model Beta; original files kept';
      else if (!hasColor) warning = 'Source magma cube color missing; original files kept';
    }
    const targetFormat = (!java && muzzle) || magmaSheet
      ? dst > rank.get('1.17.0')! ? 'color' : dst > rank.get('1.21.50')! ? 'mer' : 'mers'
      : undefined;
    let sharedMagma = false;
    let width = 0;
    const magmaMaps = magmaSheet ? new Map<string, string>() : undefined;
    const withheld = new Map<string, string>();
    const ignored = new Set<string>();
    // Check the declaration and color first, regardless of ZIP order.
    const set = primary.find(f => f.suffix === '.texture_set.json');
    let active: ReturnType<typeof material> = null;
    if (!warning && set) {
      if (!invalidSets.has(set.path)) active = material(set.bytes, from, to, magmaUV || muzzle || pig,
        muzzle || pig || magmaSheet ? primary : undefined, targetFormat, magmaMaps);
      if (!active) warning = custom;
    }
    if (magmaSheet) {
      for (const path of active?.excluded ?? []) withheld.set(path, 'Ambiguous or unselected magma material image');
      const selected = primary.filter(f => !withheld.has(f.path) && !(targetFormat === 'color' && f.suffix.startsWith('_')));
      if (ambiguous(selected)) warning ??= 'Missing or ambiguous magma texture or material; original files kept';
      primary.sort((a, b) => Number(a.suffix.startsWith('_')) - Number(b.suffix.startsWith('_')));
    }
    for (const file of primary) {
      if (warning) break;
      if (file === set || withheld.has(file.path) || (targetFormat === 'color' && file.suffix.startsWith('_'))) continue;
      if (magmaUV || muzzle) {
        try {
          if (file.suffix.endsWith('.mcmeta')) {
            if (!isStaticMobMetadata(file.bytes)) warning = layout;
            continue;
          }
          const role = magmaMaps?.get(file.path);
          const channels = file.path === active?.reduceMap ? 'reduce'
            : role === 'normal' || role === 'metalness_emissive_roughness' ? 'rgb' : undefined;
          const image = remapSheet(file, src > dst, width, muzzle ? (java ? 2 : 1) : undefined, channels);
          if (role && active && (!image || image === 'shared')) {
            delete active.json['minecraft:texture_set'][role];
            withheld.set(file.path, image === 'shared' ? 'Magma material conflict at a shared texel: ' + role
              : 'Unsupported magma material size or encoding: ' + role);
          } else if (image === 'shared' && magmaSheet) {
            sharedMagma = from === to || !file.suffix.startsWith('_');
            warning = 'Bedrock magma cube faces require different values for a shared texel';
          } else if (image === 'shared') warning = legacyTarget
            ? 'Java 1.12.2 magma cube faces require different values for a shared texel' : layout;
          else if (!image) warning = layout;
          else {
            if ('ignoredAlpha' in image && image.ignoredAlpha) ignored.add(file.path);
            width = image.width;
            changes.set(file.path, image.bytes);
          }
        } catch {
          warning = layout;
        }
      }
    }
    if (set && active) changes.set(set.path, withheld.size ? strToU8(JSON.stringify(active.json, null, 2)) : active.bytes);
    if (pig && !warning) {
      if (mounted) {
        const skin = pigBody;
        if (!skin || skin.files.some(f => plan.get(f.path)?.target !== skin.to + f.suffix)) {
          warning = 'Pig saddle requires a compatible body selected for the same version; originals kept';
        } else warning = pigSaddleCanvas(primary, skin.files, src > dst, changes);
      } else if (!pigCanvas(primary, src > dst, changes, pigOriginals)) warning = layout;
    }
    if (!hasColor && primary.length !== files.length) warning ??= magma && knownSheets
      ? 'Source magma color missing; original companion kept' : 'Source mob color missing; alternate names kept';
    // Failure in one layer cannot veto an unrelated layer's UV conversion.
    if (magma && warning && override) override = null;
    // Keep pre-supplied 2:1 sheets. A square sheet at the same path would bind to the wrong faces.
    const incompatibleSquare = from === to && ((muzzle && warning === layout) ||
      (magmaSheet && magmaUV && src < dst && warning && !protectedRef && override !== null)) &&
      primary.some(f => {
        if (f.suffix !== '.png' && f.suffix !== '.tga') return false;
        const size = sheetSize(f);
        return size && size.width === size.height && size.width % 64 === 0;
      });
    const suffixes = new Set(primary.filter(f => !withheld.has(f.path)).map(f => f.suffix));
    for (const { path, stem, suffix } of files) {
      // Even an orphaned material cannot be loaded on a pre-texture-set target.
      if (targetFormat === 'color' && suffix !== '.png' && suffix !== '.tga' &&
          (!warning || (magma && !boundTexture(stem)))) {
        hold(path, 'Texture sets require Bedrock 1.16.100 or later');
        continue;
      }
      if (warning) {
        if (magma && knownSheets && stem !== from && !boundTexture(stem)) {
          hold(path, 'Inactive magma texture. Expected ' + from);
        } else if (sharedMagma || (magma && incompatibleSquare)) {
          // Neither an incompatible square sheet nor its dormant alias is a conversion.
          hold(path, warning);
        } else if (incompatibleSquare) {
          plan.set(path, { target: path, archive: true, skip: 'Cannot bind a nonstandard raised muzzle sheet to a flat cow face' });
        } else if (legacyTarget && magmaUV && warning !== custom) {
          plan.set(path, { target: path, archive: true, skip: warning + '. The underlying pack supplies the 1.12.2 magma cube.' });
        } else plan.set(path, { target: path, warning });
        continue;
      }
      if (stem !== from) {
        plan.set(path, { target: path, archive: magma && knownSheets, skip: 'Primary mob texture for the source version is already present' });
      } else if (mounted) {
        plan.set(path, { target: to + suffix, bytes: changes.get(path), archive: true, warning: src > dst
          ? 'Extracted different saddle pixels only. Matching colors cannot identify coverage. All adult coats share this overlay.'
          : 'Flattened the saddle onto the temperate skin. Separate height and other coats are not retained.' });
      } else if (pigOriginals.has(path)) {
        plan.set(path, { target: to + suffix, bytes: changes.get(path), archive: true,
          warning: 'Unused lower pig pixels have no legacy slot. Full sheet archived' });
      } else if (withheld.has(path)) {
        hold(path, withheld.get(path)!);
        continue;
      } else if (path === set?.path && active && (active.missing.length || withheld.size)) {
        plan.set(path, { target: to + suffix, bytes: changes.get(path), archive: true,
          warning: 'Omitted missing, incompatible or unselected magma material images. Original set archived.' });
      } else if (magmaSheet && active?.dropSubsurface && (path === set?.path || path === active.reduceMap)) {
        plan.set(path, { target: to + suffix, bytes: changes.get(path), archive: true,
          warning: 'Converted magma material to MER. Target has no subsurface channel.' });
      } else if (ignored.has(path)) {
        plan.set(path, { target: to + suffix, bytes: changes.get(path), archive: true,
          warning: 'Shared magma texels use identical RGB. Original unused alpha archived.' });
      } else if (muzzle) {
        const loss = active?.dropSubsurface && path === set?.path ? ' Target MER has no subsurface channel.' : '';
        plan.set(path, { target: to + suffix, bytes: changes.get(path), archive: true,
          warning: 'Partial cow projection. The flat head shows the muzzle front but has no separate side or cap faces.' + loss });
      } else {
        const death = changes.has(path) && path.endsWith('/dragon_exploding.png');
        plan.set(path, { target: to + suffix, bytes: changes.get(path), warning: death
          ? 'Dragon death effect uses the front for both faces; original underside timing unavailable' : plan.get(path)?.warning });
      }
      if (!java && lists.size) {
        // Bedrock lists allow both a file name and an extensionless reference.
        // Rewrite only actual input entries, including removed aliases.
        const other = suffix.replace(/\.(png|tga)$/, (_, ext) => ext === 'png' ? '.tga' : '.png');
        const dest = suffixes.has(suffix) ? to + suffix : suffixes.has(other) ? to + other : null;
        moves.set(path, dest);
        if (other !== suffix) moves.set(path.slice(0, -4), dest && dest.slice(0, -4));
      }
    }
  }
  if (override) plan.set(override.path, override.change);
  for (const [path, bytes] of lists) {
    if (!moves.size) break;
    const prefix = path.match(subpack)?.[0] ?? '';
    try {
      const list = parseJsonc(strFromU8(bytes));
      if (!Array.isArray(list) || list.some(s => typeof s !== 'string')) throw new Error();
      const seen = new Set<string>();
      const updated: string[] = [];
      for (const name of list) {
        const moved = moves.get(prefix + name);
        if (moved === undefined) updated.push(name);
        else if (moved && !seen.has(moved)) {
          seen.add(moved);
          updated.push(moved.slice(prefix.length));
        }
      }
      if (updated.length !== list.length || updated.some((s, i) => s !== list[i])) plan.set(path, { target: path, bytes: strToU8(JSON.stringify(updated, null, 2)) });
    } catch {
      plan.set(path, { target: path, warning: 'Invalid Bedrock texture list; original file kept' });
    }
  }
  return plan;
}
