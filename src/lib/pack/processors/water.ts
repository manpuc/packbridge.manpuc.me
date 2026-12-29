import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { getActiveMappings, getFallbackMappings } from '../rules';
import { isSafePath } from '../security';
import { decodePngToRgbaSync, encodeRgbaToPngSync } from './image';
import { classifyBedrockPbrPath, parseTextureSetJson } from './pbr';
import type { FlipbookEntry } from './animation';

type Files = ReadonlyMap<string, { bytes: Uint8Array }>;
type WaterBinding = {
  target: string;
  tile: string;
  material: string;
  color: string;
  animation?: FlipbookEntry;
  noMaps: boolean;
  warning?: string;
};

function read(files: Files, name: string) {
  const file = files.get(name);
  if (!file) return;
  try {
    return parseJsonc(strFromU8(file.bytes)) as Record<string, any> | null;
  } catch {
    return null;
  }
}

function png(ref: unknown, dir = 'textures/') {
  if (typeof ref !== 'string') return '';
  const path = ref.trim().replace(/\\/g, '/').replace(/^\.?\//, '').replace(/\.(png|tga)$/i, '').toLowerCase();
  const name = (path.startsWith('textures/') ? path : dir + path) + '.png';
  return /^textures\/blocks?\/.+/.test(name) && isSafePath(name) && !classifyBedrockPbrPath(name) ? name : '';
}

// Resolve each face once, before the color, flipbook and PBR passes. Paths
// here use .png as the lookup key for both PNG and TGA, just like the mapper.
export function planBedrockWater(files: Files, pbr: boolean) {
  const bindings = new Map<string, WaterBinding>();
  const blocks = read(files, 'blocks.json');
  const atlas = read(files, 'textures/terrain_texture.json');
  const terrain = atlas?.texture_data;
  const bookPath = files.has('textures/flipbook_textures.json') ? 'textures/flipbook_textures.json' : 'flipbook_textures.json';
  const book = read(files, bookPath);
  const entries: FlipbookEntry[] = Array.isArray(book) ? book : [];
  const hasImage = (path: string) => files.has(path) || files.has(path.slice(0, -4) + '.tga');
  const textureSet = (path: string) => {
    const name = path.slice(0, -4) + '.texture_set.json';
    return files.get(name) ?? files.get(name + '.json');
  };
  const hasSource = (path: string) => hasImage(path) || !!textureSet(path);
  let missing = false;
  for (const kind of ['still', 'flow']) {
    const stem = `textures/blocks/water_${kind}`;
    const plain = stem + '.png', grey = stem + '_grey.png';
    const plainKey = kind === 'still' ? 'still_water' : 'flowing_water';
    const greyKey = plainKey + '_grey';
    const keys = new Set<string>();
    for (const name of ['water', 'flowing_water']) {
      const faces = (blocks?.[name] ?? blocks?.['minecraft:' + name])?.textures;
      if (!faces) continue;
      for (const face of kind === 'still' ? ['up', 'down'] : ['side', 'north', 'south', 'east', 'west']) {
        const key = typeof faces === 'string' ? faces : faces[face];
        if (key !== undefined) keys.add(typeof key === 'string' ? key : '');
      }
    }
    const greyActive = terrain?.[greyKey] || hasSource(grey) || entries.some(e => e?.atlas_tile === greyKey);
    const tile = [...keys][0] ?? (greyActive ? greyKey : plainKey);
    const declared = terrain?.[tile]?.textures;
    const fallback = tile === greyKey ? grey : tile === plainKey ? plain : '';
    const base = declared === undefined ? fallback : png(declared);
    const matches = entries.filter(e => e?.atlas_tile === tile && typeof e.flipbook_texture === 'string');
    const exact = matches.filter(e => png(e.flipbook_texture) === base);
    const animated = matches.length === 1 ? matches[0] : exact.length === 1 ? exact[0] : undefined;
    const strip = png(animated?.flipbook_texture);
    // Do not claim a non-water block (or a shared custom atlas entry) as a dedicated alias.
    const aliasAllowed = (path: string) => !!path && (path === plain || path === grey || (
      !Object.hasOwn(getActiveMappings().bedrock_to_java, path) &&
      !Object.hasOwn(getFallbackMappings().bedrock_to_java, path) &&
      !Object.entries(terrain ?? {}).some(([key, value]: [string, any]) =>
        key !== tile && key !== plainKey && key !== greyKey && png(value?.textures) === path)
    ));
    const material = aliasAllowed(strip) && hasSource(strip) ? strip : base;
    const candidates = new Set([plain, grey, base, material, png(terrain?.[plainKey]?.textures), png(terrain?.[greyKey]?.textures)]);
    let color = material;
    let noMaps = false;
    const aliases: string[] = [];
    for (const path of candidates) {
      const set = textureSet(path);
      if (!set || !aliasAllowed(path)) continue;
      const parsed = parseTextureSetJson(strFromU8(set.bytes));
      const alias = png(parsed?.color, path.slice(0, path.lastIndexOf('/') + 1));
      if (alias) aliases.push(alias);
      if (material !== path) continue;
      if (pbr && (parsed?.colorUniform || (parsed?.color && (!aliasAllowed(alias) || !hasImage(alias))))) {
        noMaps = true;
      } else if (alias && (pbr || !hasImage(material))) color = alias;
    }
    const valid = keys.size <= 1 && !!tile && aliasAllowed(material) && aliasAllowed(color) && hasImage(color);
    const binding: WaterBinding = {
      target: `assets/minecraft/textures/block/water_${kind}.png`,
      tile, material, color: valid ? color : '', animation: valid && strip === material ? animated : undefined, noMaps,
      warning: noMaps ? 'Water material color unavailable. Only the standalone image was retained'
        : blocks === null || atlas === null ? 'Invalid water references. Using standard names'
        : matches.length && (!animated || strip !== material)
        ? 'Missing or ambiguous water animation. Using the terrain texture and Java timing' : undefined,
    };
    if (!valid && (keys.size || declared !== undefined || matches.length)) missing = true;
    for (const path of [...candidates, ...aliases]) {
      if (!aliasAllowed(path)) continue;
      const prev = bindings.get(path);
      if (prev && prev !== binding) {
        // A shared alias of two dormant materials cannot disqualify the selected strips.
        if (path !== binding.color && path !== binding.material) continue;
        if (path === prev.color || path === prev.material) {
          prev.color = binding.color = '';
          missing = true;
          continue;
        }
      }
      bindings.set(path, binding);
    }
  }
  return { bindings, missing, bookPath, book };
}

// Mojang bedrock-samples v1.20.0.1..v1.21.50.7 (biomes_client.json)
// and v1.26.40.05/50.4/60.5/70.3 (biomes/ocean.client_biome.json) agree on
// ocean RGB. No numeric opacity is inferred from an absent property.
const legacyBiomes = new Set(['1.20.0', '1.20.50', '1.20.80', '1.21.0', '1.21.50']);
const clientBiomes = new Set(['1.26.40', '1.26.50', '1.26.60', '1.26.70']);

export function oceanAppearance(files: Files, version?: string) {
  if (!version || (!legacyBiomes.has(version) && !clientBiomes.has(version))) return;
  const legacy = legacyBiomes.has(version);
  const path = legacy ? 'biomes_client.json' : 'biomes/ocean.client_biome.json';
  const file = read(files, path);
  if (file === null) return;
  const biome = legacy ? undefined : file?.['minecraft:client_biome'];
  const water = biome?.components?.['minecraft:water_appearance'];
  if (!legacy && file && (!water || biome.description?.identifier !== 'minecraft:ocean')) return;
  const configured = legacy ? file?.biomes?.ocean?.water_surface_color : water?.surface_color;
  const color = configured === undefined && !water ? '#1787D4' : configured;
  const opacity = water?.surface_opacity;
  if (typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color)) return;
  if (opacity !== undefined && (typeof opacity !== 'number' || opacity < 0 || opacity > 1)) return;
  return { color, opacity: opacity as number | undefined, source: configured === undefined ? 'vanilla' : path, edition: 'Bedrock' };
}

// Verified worldgen/biome/ocean.json sources in docs/java-ocean.md.
// A single old sheet cannot represent all source biome colours.
const javaOceanVersions = new Set([
  '1.16.2', '1.17.0', '1.18.0', '1.18.2', '1.19.0', '1.19.3', '1.19.4',
  '1.20.0', '1.20.2', '1.20.3', '1.20.5', '1.21.0', '1.21.2', '1.21.4',
  '1.21.5', '1.21.6', '1.21.7', '1.21.9', '1.21.11', '26.1.0', '26.2.0', '26.3.0', '26.4.0',
]);

export function javaOceanAppearance(version: string, files: Iterable<[string, Uint8Array]>) {
  if (!javaOceanVersions.has(version)) return;
  for (const [path, bytes] of files) {
    if (/^(?:data\/minecraft\/worldgen\/biome\/|assets\/minecraft\/(?:(?:optifine|mcpatcher)\/(?:color\.properties|colormap\/water)|textures\/colormap\/water))/i.test(path)) return;
    if (path.toLowerCase() !== 'assets/minecraft/atlases/blocks.json') continue;
    // Standard atlas entries keep their texture IDs. A sprite alias,
    // filter or other custom source can replace the water independently.
    try {
      const atlas = parseJsonc(strFromU8(bytes)) as { sources?: Record<string, unknown>[] };
      if (!Array.isArray(atlas?.sources)) return;
      for (const entry of atlas.sources) {
        if ((entry?.type === 'directory' || entry?.type === 'minecraft:directory') &&
            typeof entry.source === 'string' && entry.prefix === entry.source + '/') continue;
        if ((entry?.type === 'single' || entry?.type === 'minecraft:single') &&
            typeof entry.resource === 'string' && entry.sprite === undefined) continue;
        return;
      }
    } catch { return; }
  }
  return { color: '#3f76e4', opacity: undefined, source: 'vanilla ' + version, edition: 'Java' };
}

export function legacyWater(bytes: Uint8Array, appearance: ReturnType<typeof oceanAppearance>, flow: boolean) {
  if (appearance?.edition === 'Java' && bytes[24] > 8) return;
  const image = decodePngToRgbaSync(bytes);
  if (!image) return;
  const { width, height, rgba } = image;
  if (appearance?.edition === 'Java' && height % width !== 0) return;
  // A coloured edge or animation frame must not disable the ocean tint
  // for every other frame of a flowing-water strip.
  const neutral = (i: number) => rgba[i] === rgba[i + 1] && rgba[i] === rgba[i + 2];
  let hasColor = false, hasGrey = false;
  for (let i = 0; i < rgba.length && !(hasColor && hasGrey); i += 4) {
    if (!rgba[i + 3]) continue;
    if (neutral(i)) hasGrey = true;
    else hasColor = true;
  }
  if (hasColor && (!flow || !hasGrey || height % width !== 0)) {
    return { bytes, reason: 'Colored water preserved without a second tint. Legacy biome appearance is approximate' };
  }
  if (!appearance) return { bytes, reason: 'Water tint and opacity unverified. Original colors preserved for legacy Java' };
  const { color, opacity, source } = appearance;
  const rgb = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  for (let i = 0; i < rgba.length; i += 4) {
    if (!rgba[i + 3] || (hasColor && !neutral(i))) continue;
    for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(rgba[i + c] * rgb[c] / 255);
    if (opacity !== undefined) rgba[i + 3] = Math.round(rgba[i + 3] * opacity);
  }
  const scope = hasColor ? ' on neutral pixels only, colored pixels preserved' : '';
  const alpha = opacity === undefined ? 'original alpha preserved' : `alpha multiplied by ${opacity}`;
  return {
    bytes: encodeRgbaToPngSync(width, height, rgba),
    reason: `Legacy Java water approximated from ${appearance.edition} ocean ${color} (${source}), ${alpha}${scope}. Biome differences cannot be retained`,
  };
}
