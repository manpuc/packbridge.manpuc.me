import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { getActiveMappings, getFallbackMappings, getTargetContext } from '../rules';
import { getPngDimensions, MAX_IMAGE_PIXELS } from './image';

const java = 'assets/minecraft/textures/';
const oldHelmet = java + 'models/armor/turtle_layer_1.png';
const pairs = [
  { role: 'cow', je: java + 'entity/cow/cow_temperate.png', be: 'textures/entity/cow/cow_v2.png', height: 64 },
  { role: 'helmet', je: java + 'entity/equipment/humanoid/turtle_scute.png', be: 'textures/models/armor/turtle_1.png', height: 32 },
] as const;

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

// JE 26.4 and BE 1.26.60/70. These are path corrections only. A pack
// overriding the model keeps its existing routing and original pixel layout.
export function createVanillaReferences(
  toBedrock: boolean,
  entries: Iterable<[string, Uint8Array]>,
  bindings: { identifiers: Set<string>; textures: Set<string> },
) {
  let cowOverride = false;
  let helmetOverride = false;
  for (const id of bindings.identifiers) {
    if (/^(?:minecraft:)?cow(?:$|[0-9]|_temperate)/i.test(id)) cowOverride = true;
    if (/^(?:minecraft:)?turtle_(?:helmet|scute)(?:$|[.0-9])/i.test(id)) helmetOverride = true;
  }
  for (const [path, bytes] of entries) {
    if (toBedrock) {
      if (path === 'assets/minecraft/equipment/turtle_scute.json' && !usesStandardHelmet(bytes)) helmetOverride = true;
    } else if (/^(?:models|render_controllers)\/.+\.json$/i.test(path)) {
      const text = strFromU8(bytes);
      if (/"(?:geometry|controller\.render)\.cow(?:\.v2|\.v3)?[":]/i.test(text)) cowOverride = true;
      if (/"(?:geometry\.(?:player|humanoid)\.armor(?:\.helmet)?|controller\.render\.armor)[":]/i.test(text)) helmetOverride = true;
    }
  }
  const references = new Map<string, { target: string; height: number; custom: boolean }>();
  for (const pair of pairs) {
    const source = toBedrock ? pair.je : pair.be;
    const mapped = getTargetContext(source, toBedrock ? 'java-to-bedrock' : 'bedrock-to-java');
    const generic = toBedrock ? source.slice('assets/minecraft/'.length) : 'assets/minecraft/' + source;
    // Preserve explicit mappings. Only the old generated turtle armor path
    // needs upgrading to the modern humanoid equipment directory.
    const generated = toBedrock
      ? Object.hasOwn(getActiveMappings().java_to_bedrock, source) ||
        Object.hasOwn(getFallbackMappings().java_to_bedrock, source.replace('assets/minecraft/', 'assets/'))
      : Object.hasOwn(getActiveMappings().bedrock_to_java, source) ||
        Object.hasOwn(getFallbackMappings().bedrock_to_java, source);
    if (!mapped) continue;
    if ((generated || mapped !== generic) && !(pair.role === 'helmet' && mapped === oldHelmet)) continue;
    const custom = (pair.role === 'cow' ? cowOverride : helmetOverride) ||
      bindings.textures.has(source.slice(0, -4));
    references.set(source, { target: custom ? mapped : toBedrock ? pair.be : pair.je, height: pair.height, custom });
  }
  return (path: string) => references.get(path.toLowerCase().replace(/\.tga$/, '.png'));
}

export function matchesVanillaSheet(bytes: Uint8Array, height: number): boolean {
  const dims = getPngDimensions(bytes);
  return !!dims && dims.width % 64 === 0 && dims.height === dims.width / 64 * height &&
    dims.width * dims.height <= MAX_IMAGE_PIXELS;
}
