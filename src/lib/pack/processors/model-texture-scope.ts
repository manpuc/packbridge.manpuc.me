import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { isSafePath } from '../security';
import { isBedrockModelPath, isJavaModelPath } from './models';
import { parseTextureSetJson } from './pbr';
import type { ConversionDirection } from '../types';

// Entity texture families used by the Java 26.4 and Bedrock 26.70 models.
// Keep block renderers (conduit, chest, bell, signs, etc.) out of this list.
const mobFamilies = new Set((
  'allay armadillo armor_stand armorstand axolotl bat bear bee blaze breeze camel camel_husk cat chicken ' +
  'copper_golem cow creaking creeper dolphin dragon elytra enderdragon enderman endermite fish fox frog frostbite ' +
  'ghast glow_squid goat guardian happy_ghast harness hoglin horse horse2 illager iron_golem llama nautilus ' +
  'npc panda parched parrot phantom pig piglin player polarbear polar_bear rabbit sheep shulker silverfish ' +
  'skeleton slime sniffer snow_golem snowman spider spider_eyes phantom_eyes squid strider sulfur_cube tadpole turtle vex villager villager2 ' +
  'trident trident_riptide wandering_trader warden witch wither wither_boss wolf zoglin zombie zombie_villager zombie_villager2 zombie_pigman'
).split(' '));
const bedrockMobFiles = new Set('saddle saddle_v2 agent alex bat_v2 char dummy guardian_elder pillager sea_turtle steve vindicator'.split(' '));

function textureStem(path: string): string {
  return path.replace(/\.texture_set\.json(?:\.json)?$|\.(?:png|tga)(?:\.mcmeta)?$/i, '')
    .replace(/_(?:normal|heightmap|mers?|n|s)$/i, '');
}

function isVanillaModelTexture(path: string): boolean {
  if (/^assets\/minecraft\/(?:optifine|mcpatcher)\/(?:cem|random\/entity|mob)\//.test(path)) return true;
  if (/^(?:textures\/models\/armor|assets\/minecraft\/textures\/models\/armor)\//.test(path)) return true;
  return isVanillaEntityTexture(path);
}

export function isVanillaEntityTexture(path: string): boolean {
  const relative = path.replace(/^(?:assets\/minecraft\/)?textures\/entity\//, '');
  if (relative === path) return false;
  if (/^equipment\/(?:humanoid(?:_leggings|_baby)?|wings|horse_body|wolf_body|llama_body|nautilus_body|happy_ghast_body|[a-z_]+_saddle)\//.test(relative)) return true;
  const family = textureStem(relative).split('/')[0];
  return mobFamilies.has(family) || bedrockMobFiles.has(family);
}

function isOrdinaryTexture(path: string): boolean {
  return /^(?:assets\/[^/]+\/)?textures\/(?:blocks?|items?)\//.test(path);
}

/** Collect explicit source-model bindings before the converter releases source bytes. */
export function getBedrockModelBindings(entries: Iterable<[string, Uint8Array]>, checkAdultSheep = false): {
  textures: Set<string>;
  identifiers: Set<string>;
} {
  const textures = new Set<string>();
  const identifiers = new Set<string>();
  for (const [path, bytes] of entries) {
    // A geometry or controller can override the vanilla sheep without a
    // replacement client_entity. Its atlas need not use the skin mask.
    if (checkAdultSheep && /^(?:models|render_controllers)\/.+\.json$/i.test(path) &&
        /"(?:geometry|controller\.render)\.sheep(?!\.baby[.":])[.":]/i.test(strFromU8(bytes))) {
      identifiers.add('minecraft:sheep');
    }
    const match = /^(subpacks\/[^/]+\/)?(?:entity|attachables)\/.+\.json$/i.exec(path);
    if (!match) continue;
    try {
      const data = parseJsonc(strFromU8(bytes)) as Record<string, any> | null;
      const desc = data?.['minecraft:client_entity']?.description ?? data?.['minecraft:attachable']?.description;
      if (!desc) continue;
      if (typeof desc.identifier === 'string') identifiers.add(desc.identifier.toLowerCase());
      for (const value of Object.values(desc.textures ?? {})) {
        if (typeof value !== 'string') continue;
        const texture = value.toLowerCase();
        if (texture.startsWith('textures/') && isSafePath(texture) && !isOrdinaryTexture(texture)) {
          textures.add((match[1] ?? '') + textureStem(texture));
        }
      }
    } catch {
      // An invalid descriptor cannot establish a texture reference.
    }
  }
  return { textures, identifiers };
}

export function getJavaCemBindings(entries: Iterable<[string, Uint8Array]>): {
  textures: Set<string>;
  identifiers: Set<string>;
} {
  const textures = new Set<string>();
  const identifiers = new Set<string>();
  for (const [path, bytes] of entries) {
    const model = path.toLowerCase().match(/^assets\/([^/]+)\/(?:optifine|mcpatcher)\/cem\/(.+)\.(jem|jpm)$/);
    if (!model) continue;
    if (model[3] === 'jem') identifiers.add(model[2].split('/').pop()!);
    try {
      const pending = [parseJsonc(strFromU8(bytes))];
      while (pending.length > 0) {
        const node = pending.pop();
        if (typeof node !== 'object' || node === null) continue;
        for (const [key, value] of Object.entries(node)) {
          if (key !== 'texture' || typeof value !== 'string') {
            if (typeof value === 'object' && value !== null) pending.push(value);
            continue;
          }
          const texture = value.toLowerCase().replace(/^\//, '');
          const ns = texture.match(/^([a-z0-9_.-]+):(.+)$/);
          const name = ns?.[2] ?? texture;
          const asset = name.startsWith('assets/') ? name : name.startsWith('textures/') || ns
            ? 'assets/' + (ns?.[1] ?? model[1]) + '/' + (name.startsWith('textures/') ? name : 'textures/' + name)
            : path.slice(0, path.lastIndexOf('/') + 1) + name;
          if (isSafePath(asset) && !isOrdinaryTexture(asset)) textures.add(textureStem(asset.toLowerCase()));
        }
      }
    } catch {
      // Preserve the model-name boundary even when the descriptor cannot be read.
    }
  }
  return { textures, identifiers };
}

function texturePathNoExt(path: string): string {
  return path.replace(/\.texture_set\.json(?:\.json)?$|\.(?:png|tga)(?:\.mcmeta)?$/i, '');
}

function normalizeTextureSetRef(dir: string, ref: string): string | null {
  const clean = ref.trim().toLowerCase().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\.(?:png|tga)$/i, '');
  if (!clean) return null;
  const candidate = clean.startsWith('textures/') ? clean : dir + clean;
  if (!isSafePath(candidate) || isOrdinaryTexture(candidate)) return null;
  return candidate;
}

export function createModelAssetFilter(
  direction: ConversionDirection,
  entries: Iterable<[string, Uint8Array]>
): (path: string) => boolean {
  const bedrock = direction === 'bedrock-to-java';
  const modelEntries = bedrock ? Array.from(entries) : [];
  const bindings = bedrock ? getBedrockModelBindings(modelEntries).textures : getJavaCemBindings(entries).textures;
  const isModelTexture = (path: string) => isVanillaModelTexture(path) || bindings.has(textureStem(path));
  const modelTextureSetRefs = new Set<string>();
  const nonModelTextureSetRefs = new Set<string>();
  for (const [path, bytes] of modelEntries) {
    const lower = path.toLowerCase();
    if (!/\.texture_set\.json(?:\.json)?$/.test(lower)) continue;
    const set = parseTextureSetJson(strFromU8(bytes));
    if (!set) continue;
    const dir = lower.slice(0, lower.lastIndexOf('/') + 1);
    const isModelSet = isModelTexture(lower);
    const refs = isModelSet
      ? [set.color, set.normal, set.mer, set.heightmap]
      : [set.normal, set.mer, set.heightmap];
    const targetRefs = isModelSet ? modelTextureSetRefs : nonModelTextureSetRefs;
    for (const ref of refs) {
      if (!ref) continue;
      const candidate = normalizeTextureSetRef(dir, ref);
      if (candidate) targetRefs.add(candidate);
    }
  }
  return (path) => {
    const lower = path.toLowerCase();
    if (isOrdinaryTexture(lower)) return false;
    const noExt = texturePathNoExt(lower);
    const isTextureSetJson = /\.texture_set\.json(?:\.json)?$/.test(lower);
    if (isModelTexture(lower)) return true;
    if (!isTextureSetJson && nonModelTextureSetRefs.has(noExt)) return false;
    if (!isTextureSetJson && modelTextureSetRefs.has(noExt)) return true;
    if (bedrock) {
      return isBedrockModelPath(lower) ||
        /^(?:entity|attachables|animations|animation_controllers|render_controllers)\/.+\.json$/.test(lower);
    }
    return isJavaModelPath(lower);
  };
}
