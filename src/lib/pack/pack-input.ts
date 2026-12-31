import { PackReadError } from './read-failure';
import { strFromU8 } from 'fflate';
import { detectAudioFormat } from './processors/audio';
import { getPngDimensions } from './processors/image';
import { inspectSubpacks } from './subpacks';
import { parseJsonc } from './metadata';
import type { PackType } from './types';
import { BEDROCK_VERSIONS, JAVA_VERSIONS, getBedrockVersionByEngineVersion, javaFormatRange } from './versions';

export const MAX_PACK_METADATA_BYTES = 2 * 1024 * 1024;

// Look for a resource role, not an extension somewhere in the archive.
// In particular assets/<namespace>/textures never denotes a Bedrock root.
export function resourceEdition(path: string, declared = false): PackType | undefined {
  const je = /^assets\/([a-z0-9_.-]+)\/(.+)$/i.exec(path);
  if (je) {
    const asset = je[2];
    if (/^textures\/.+\.(?:png(?:\.mcmeta)?|tga|jpe?g|webp)$/i.test(asset) &&
        (declared || /^textures\/(?:blocks?|items?|entity|gui|models|environment|particle|painting|font|misc|map|mob_effect|trims|colormap|effect|equipment|block_entity)\//i.test(asset)) ||
        /^(?:sounds\.json|sounds\/.+\.(?:ogg|wav|mp3|fsb)|lang\/[^/]+\.(?:json|lang)|texts\/splashes\.txt)$/i.test(asset) ||
        /^(?:models|blockstates|items|atlases|equipment|particles|post_effect|font)\/.+\.json$/i.test(asset) ||
        /^(?:optifine|mcpatcher)\/.+\.(?:png|jem|jpm|properties|json)$/i.test(asset) ||
        /^(?:font\/.+\.(?:ttf|otf|bin|zip)|shaders\/.+\.(?:json|fsh|vsh|glsl))$/i.test(asset)) return 'java';
    return;
  }
  const be = path.replace(/^subpacks\/[^/]+\//i, '');
  if (/^textures\/.+\.(?:png|tga|jpe?g|webp|texture_set\.json)$/i.test(be) &&
      (declared || /^textures\/(?:blocks?|items?|entity|gui|ui|models|environment|particle|painting|font|map|misc|trims|colormap|title|effects|persona)\//i.test(be)) ||
      /^(?:textures\/(?:terrain_texture|item_texture|flipbook_textures)|blocks|sounds|sounds\/sound_definitions|(?:texts\/)?splashes)\.json$/i.test(be) ||
      /^(?:ui|entity|models|attachables|render_controllers|particles|animations|animation_controllers|fogs|biomes|textures\/ui)\/.+\.json$/i.test(be) ||
      /^(?:texts\/[^/]+\.lang|font\/.+\.(?:png|tga|bin|json|ttf|otf)|materials\/.+\.material)$/i.test(be) ||
      /^sounds\/.+\.(?:ogg|fsb|wav|mp3)$/i.test(be) && (declared || be.indexOf('/', 7) >= 0)) return 'bedrock';
}

// Ignore metadata in an unrelated wrapper when a nested pack has its own
// declaration and assets. Never combine siblings based on central-directory order.
export function packRoot(paths: string[]): string {
  const declarations = new Set<string>();
  const javaRoots = new Set<string>();
  const roots = new Set<string>();
  for (const path of paths) {
    if (/(^|\/)(pack\.mcmeta|manifest\.json)$/.test(path)) declarations.add(path.slice(0, path.lastIndexOf('/') + 1));
    if (/(^|\/)pack\.mcmeta$/.test(path)) javaRoots.add(path.slice(0, -'pack.mcmeta'.length));
  }
  const starts = /(^|\/)(?:assets|textures|texts|sounds|models|entity|render_controllers|animations|animation_controllers|attachables|font|ui|subpacks|particles|materials|fogs|biomes|(?:blocks|sounds|splashes)\.json)(?=\/|$)/gi;
  for (const path of paths) {
    for (const start of path.matchAll(starts)) {
      const offset = start.index + start[1].length;
      const root = path.slice(0, offset);
      if (!resourceEdition(path.slice(offset), declarations.has(root))) continue;
      roots.add(root);
      break;
    }
  }
  // An overlay can carry its own ignored pack.mcmeta. Read the parent first.
  for (const candidate of javaRoots) {
    const parent = candidate.slice(0, candidate.lastIndexOf('/', candidate.length - 2) + 1);
    if (javaRoots.has(parent) && roots.has(candidate)) roots.add(parent);
  }
  const paired = [...declarations].filter(r => roots.has(r));
  const candidates = paired.length ? paired : [...(declarations.size ? declarations : roots)];
  if (!candidates.length) return '';
  const first = candidates.reduce((a, b) => a.length < b.length ? a : b);
  if (candidates.some(r => !r.startsWith(first))) throw new Error('INVALID_PACK_MULTIPLE');
  return first;
}

function decode(text: string | null) {
  if (!text) return;
  try {
    const data = parseJsonc(text);
    if (data && typeof data === 'object' && !Array.isArray(data)) return data as Record<string, any>;
  } catch { /* A partial pack can still have a usable resource structure. */ }
}

function engineVersion(value: unknown): [number, number, number] | undefined {
  const parts = typeof value === 'string' && /^\d+\.\d+\.\d+$/.test(value) ? value.split('.').map(Number) : value;
  if (Array.isArray(parts) && parts.length === 3 && parts[0] > 0 &&
      parts.every(n => Number.isSafeInteger(n) && n >= 0)) return [parts[0], parts[1], parts[2]];
}

export type InputWarning = 'warnInvalidMetadata' | 'warnMissingMetadata' | 'warnMixedPack' |
  'warnJavaStructure' | 'warnBedrockStructure' | 'warnOldFolders' | 'warnNewFolders' | 'warnSourceIgnored' | 'warnUnlistedBedrock';

export interface PackIndex {
  root: string;
  fileKeys: string[];
  directoryKeys?: string[];
  packMcmetaText: string | null;
  manifestText: string | null;
}

export function inspectPack(index: PackIndex, files?: Record<string, Uint8Array>) {
  const { root, fileKeys, packMcmetaText, manifestText } = index;
  const je = decode(packMcmetaText);
  const be = decode(manifestText);
  const range = je?.pack != null && typeof je.pack === 'object' ? javaFormatRange(je.pack) : undefined;
  const javaDeclared = !!range && !range.incomplete;
  const modules: Record<string, any>[] | undefined = Array.isArray(be?.modules) ? be.modules : undefined;
  const resource = modules?.find(m => m?.type === 'resources');
  const engine = engineVersion(be?.header?.min_engine_version);
  const bedrockDeclared = !!resource && !!engine && [1, 2, 3].includes(be?.format_version);
  const warnings: InputWarning[] = [];
  const overlays: { directory: string; range: ReturnType<typeof javaFormatRange> }[] = [];
  const entries = je?.overlays?.entries;
  if (Array.isArray(entries)) {
    // 1.21.9+ requires formats on all layers if any layer covers a pre-65 release.
    const modern = je?.pack?.min_format !== undefined;
    const legacy = entries.some(entry => {
      const value = entry?.min_format;
      return (Array.isArray(value) ? value[0] : value) < 65;
    });
    for (const entry of entries) {
      const directory = entry?.directory;
      const validDir = typeof directory === 'string' && /^[a-z0-9_-]+$/.test(directory);
      const validFields = !modern || (entry?.min_format !== undefined && (entry?.formats !== undefined) === legacy);
      const bounds = validDir && validFields ? javaFormatRange(entry, true) : undefined;
      if (!bounds && !warnings.length) warnings.push('warnInvalidMetadata');
      if (validDir) overlays.push({ directory, range: bounds });
    }
  } else if (je?.overlays !== undefined) {
    warnings.push('warnInvalidMetadata');
  }
  const overlayDirs = new Set(overlays.map(o => o.directory));
  const nested = new Set<string>();
  for (const path of fileKeys) {
    if (!path.startsWith(root) || !/\/(?:pack\.mcmeta|manifest\.json)$/.test(path)) continue;
    const subdir = path.slice(root.length, path.lastIndexOf('/'));
    if (subdir && !overlayDirs.has(subdir)) nested.add(subdir);
  }

  let java = false, bedrock = false, old = false, modern = false, icon = false;
  for (const path of fileKeys) {
    if (!path.startsWith(root)) continue;
    const rel = path.slice(root.length);
    const slash = rel.indexOf('/');
    const overlay = slash > 0 && overlayDirs.has(rel.slice(0, slash)) && rel.startsWith('/assets/', slash);
    const pathInPack = overlay ? rel.slice(slash + 1) : rel;
    const edition = resourceEdition(pathInPack, pathInPack.startsWith('assets/') ? javaDeclared : bedrockDeclared);
    if (nested.size && !edition && !overlay) {
      for (let pos = slash; pos > 0; pos = rel.indexOf('/', pos + 1)) {
        if (nested.has(rel.slice(0, pos)) && resourceEdition(rel.slice(pos + 1), true)) {
          throw new Error('INVALID_PACK_MULTIPLE');
        }
      }
    }
    // A partial Java format can identify a real pack even if a leaf fails
    // decoding. Keep that failure classified by its processor.
    if (files && edition && !(edition === 'java' ? range : bedrockDeclared) && !(edition === 'java' ? java : bedrock) &&
        !hasResourceContent(pathInPack, files[path])) continue;
    if (edition === 'java') java = true;
    if (edition === 'bedrock') bedrock = true;
    if (/^assets\/minecraft\/textures\/(?:blocks|items)\/.+\.png$/.test(rel)) old = true;
    if (/^assets\/minecraft\/textures\/(?:block|item)\/.+\.png$/.test(rel)) modern = true;
    if (/^(?:pack\.png|pack_icon\.(?:png|tga))$/i.test(rel)) icon = true;
  }

  // An icon can explain an existing zero-conversion result. It can never
  // authorize an unrelated file as a successful output.
  if (!java && !bedrock && icon) {
    java = !!range;
    bedrock = bedrockDeclared || !!(be?.header?.uuid && be.header.version);
  }
  if (javaDeclared && !bedrockDeclared && !java && bedrock) throw new Error('INVALID_PACK_JAVA');
  if (bedrockDeclared && !javaDeclared && !bedrock && java) throw new Error('INVALID_PACK_BEDROCK');
  const editions: PackType[] = [];
  if (java && (javaDeclared || !bedrockDeclared)) editions.push('java');
  if (bedrock && (!modules?.length || resource) && (bedrockDeclared || !javaDeclared)) editions.push('bedrock');
  if (!editions.length) {
    const failure = bedrock && modules?.length && !resource ? 'bedrock_modules'
      : packMcmetaText != null && !je ? 'java_metadata'
      : manifestText != null && !be ? 'bedrock_metadata'
      : files ? 'input_content' : 'no_entries';
    throw new PackReadError('INVALID_PACK', failure);
  }

  if (javaDeclared && bedrockDeclared || editions.length > 1) warnings.push('warnMixedPack');
  else if (javaDeclared && bedrock) warnings.push('warnJavaStructure');
  else if (bedrockDeclared && java) warnings.push('warnBedrockStructure');
  if (!javaDeclared && !bedrockDeclared && !warnings.includes('warnInvalidMetadata')) {
    warnings.push(fileKeys.includes(root + 'pack.mcmeta') || fileKeys.includes(root + 'manifest.json')
      ? 'warnInvalidMetadata' : 'warnMissingMetadata');
  }
  if (javaDeclared && old !== modern && !overlayDirs.size) {
    if (old && range.min >= 4) warnings.push('warnOldFolders');
    if (modern && range.max < 4) warnings.push('warnNewFolders');
  }
  const choices = range ? JAVA_VERSIONS.filter(v => range.matches(v.packFormat)) : [];
  // min_engine_version is a floor, not a claim that every asset was authored for that release.
  const bedrockChoices = !bedrockDeclared ? BEDROCK_VERSIONS : BEDROCK_VERSIONS.filter(({ minEngineVersion: v }) => {
    const i = v.findIndex((n, i) => n !== engine[i]);
    return i < 0 || v[i] > engine[i];
  });
  return {
    root, je, be, resource, engine, bedrockDeclared, range, editions, warnings, overlays,
    subpacks: inspectSubpacks(index, be),
    javaDefault: choices[0], javaChoices: javaDeclared ? choices : JAVA_VERSIONS, bedrockChoices,
  };
}
export type PackInput = ReturnType<typeof inspectPack>;

// The minimum can fall between releases. Keep its actual value for numeric
// boundaries, mapping keys and exact-version gates. Only indexed plans use
// the preceding schema, and still validate the source assets before moving them.
export function resolveBedrockSource(pack: PackInput | null, requested?: string) {
  const selected = (pack?.bedrockChoices ?? BEDROCK_VERSIONS).find(v => v.id === requested);
  const engine = selected?.minEngineVersion ?? pack?.engine;
  const id = engine?.join('.');
  const schemaId = selected?.id ?? (engine && getBedrockVersionByEngineVersion(engine)) ?? undefined;
  return { id, engine, schemaId, unlisted: !!id && id !== schemaId };
}
export type BedrockSource = ReturnType<typeof resolveBedrockSource>;

// A copy of a README, an icon, a loose sidecar or generated metadata does
// not make a usable pack. Check the first real output before finalization.
export function hasResourceContent(path: string, bytes: Uint8Array) {
  if (!bytes.length) return false;
  if (/\.png$/i.test(path)) return !!getPngDimensions(bytes) && bytes.length >= 57;
  if (/\.tga$/i.test(path)) return !!getPngDimensions(bytes) ||
    bytes.length > 18 && [1, 2, 3, 9, 10, 11].includes(bytes[2]) && !!(bytes[12] | bytes[13]) && !!(bytes[14] | bytes[15]);
  if (/\.jpe?g$/i.test(path)) return bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (/\.webp$/i.test(path)) return bytes.length > 12 && strFromU8(bytes.subarray(0, 4)) === 'RIFF' && strFromU8(bytes.subarray(8, 12)) === 'WEBP';
  if (/\.(?:ogg|wav|mp3)$/i.test(path)) return bytes.length > 4 && detectAudioFormat(bytes) === path.slice(-3).toLowerCase();
  if (/\.fsb$/i.test(path)) return strFromU8(bytes.subarray(0, 3)) === 'FSB';
  if (/\.lang$/i.test(path)) return /^[^#=\r\n]+=/m.test(strFromU8(bytes));
  if (/\.mcmeta$/i.test(path)) return false;
  if (!/\.(?:json|jem|jpm)$/i.test(path)) return true;
  if (/\/flipbook_textures\.json$/i.test(path)) {
    try {
      const entries = parseJsonc(strFromU8(bytes));
      return Array.isArray(entries) && entries.some(e => e?.flipbook_texture && e.atlas_tile);
    } catch { return false; }
  }
  const data = decode(strFromU8(bytes));
  if (!data || !Object.keys(data).length) return false;
  const populated = (value: unknown) => !!value && typeof value === 'object' && Object.keys(value).length > 0;
  if (/\/lang\//i.test(path)) return Object.values(data).some(v => typeof v === 'string');
  if (/\/(?:terrain|item)_texture\.json$/i.test(path)) {
    const ref = (item: any) => typeof item === 'string' ? !!item.trim() : typeof item?.path === 'string' && !!item.path.trim();
    return Object.values(data.texture_data ?? {}).some((entry: any) => {
      const textures = entry?.textures;
      const list = Array.isArray(textures) ? textures : [textures];
      return list.some(t => ref(t) || Array.isArray(t?.variations) && t.variations.some(ref));
    });
  }
  if (/\/sound_definitions\.json$/i.test(path) || /\/sounds\.json$/i.test(path)) {
    return Object.values(data.sound_definitions ?? data).some(e => e && typeof e === 'object' && 'sounds' in e && Array.isArray(e.sounds));
  }
  if (/\/models\//i.test(path) && path.startsWith('assets/')) {
    return typeof data.parent === 'string' && !!data.parent || populated(data.textures) ||
      populated(data.elements) || populated(data.layers) || !!data.loader;
  }
  if (/\/blockstates\//i.test(path)) return populated(data.variants) || populated(data.multipart);
  if (/\/items\//i.test(path) && path.startsWith('assets/')) return populated(data.model);
  if (/\/atlases\//i.test(path)) return Array.isArray(data.sources);
  if (/\/equipment\//i.test(path)) return populated(data.layers);
  if (/\/font\/.*\.json$/i.test(path)) return Array.isArray(data.providers);
  if (/\.texture_set\.json$/i.test(path)) return !!data['minecraft:texture_set'];
  if (path === 'blocks.json') return Object.values(data).some(entry => entry?.textures || entry?.sound || entry?.carried_textures);
  if (path === 'sounds.json') return !!(data.entity_sounds || data.block_sounds || data.individual_event_sounds || data.interactive_sounds);
  if (path.startsWith('models/')) return !!data['minecraft:geometry'] || Object.keys(data).some(k => k.startsWith('geometry.'));
  if (path.startsWith('entity/')) return !!data['minecraft:client_entity'];
  if (path.startsWith('attachables/')) return !!data['minecraft:attachable'];
  if (path.startsWith('animations/')) return !!data.animations;
  if (path.startsWith('animation_controllers/')) return !!data.animation_controllers;
  if (path.startsWith('render_controllers/')) return !!data.render_controllers;
  if (path.startsWith('particles/')) return !!data.particle_effect;
  if (path.startsWith('fogs/')) return !!data['minecraft:fog_settings'];
  if (path.startsWith('biomes/')) return !!data['minecraft:client_biome'];
  if (path.startsWith('ui/')) return !!data.namespace || populated(data.ui_defs) || populated(data.variables) ||
    Object.keys(data).some(k => k.startsWith('$') || k.includes('@'));
  return true;
}
