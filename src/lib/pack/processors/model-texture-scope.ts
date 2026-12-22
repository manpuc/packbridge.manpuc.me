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
  'copper_golem cow creaking creeper dolphin dragon enderdragon enderman endermite fish fox frog frostbite ' +
  'ghast glow_squid goat guardian happy_ghast harness hoglin horse horse2 illager iron_golem llama nautilus ' +
  'npc panda parched parrot phantom pig piglin player polarbear polar_bear rabbit sheep shulker silverfish ' +
  'skeleton slime sniffer snow_golem spider squid strider sulfur_cube tadpole turtle vex villager villager2 ' +
  'wandering_trader warden witch wither wither_boss wolf zoglin zombie zombie_villager zombie_villager2'
).split(' '));
const bedrockMobFiles = new Set('agent alex bat_v2 char dummy guardian_elder pillager sea_turtle steve vindicator'.split(' '));

function textureStem(path: string): string {
  return path.replace(/\.texture_set\.json(?:\.json)?$|\.(?:png|tga)(?:\.mcmeta)?$/i, '')
    .replace(/_(?:normal|heightmap|mers?|n|s)$/i, '');
}

function isVanillaModelTexture(path: string): boolean {
  if (/^assets\/minecraft\/(?:optifine|mcpatcher)\/(?:cem|random\/entity|mob)\//.test(path)) return true;
  if (/^(?:textures\/models\/armor|assets\/minecraft\/textures\/models\/armor)\//.test(path)) return true;
  const relative = path.replace(/^(?:assets\/minecraft\/)?textures\/entity\//, '');
  if (relative === path) return false;
  if (/^equipment\/(?:humanoid(?:_leggings|_baby)?|horse_body|wolf_body|llama_body)\//.test(relative)) return true;
  const family = textureStem(relative).split('/')[0];
  return mobFamilies.has(family) || bedrockMobFiles.has(family);
}

function isOrdinaryTexture(path: string): boolean {
  return /^(?:assets\/[^/]+\/)?textures\/(?:blocks?|items?)\//.test(path);
}

/** Collect explicit source-model bindings before the converter releases source bytes. */
export function getBedrockModelBindings(entries: Iterable<[string, Uint8Array]>): {
  textures: Set<string>;
  identifiers: Set<string>;
} {
  const textures = new Set<string>();
  const identifiers = new Set<string>();
  for (const [path, bytes] of entries) {
    if (!/^(?:entity|attachables)\/.+\.json$/i.test(path)) continue;
    try {
      const data = parseJsonc(strFromU8(bytes)) as Record<string, any> | null;
      const desc = data?.['minecraft:client_entity']?.description ?? data?.['minecraft:attachable']?.description;
      if (!desc) continue;
      if (typeof desc.identifier === 'string') identifiers.add(desc.identifier.toLowerCase());
      for (const value of Object.values(desc.textures ?? {})) {
        if (typeof value !== 'string') continue;
        const texture = value.toLowerCase();
        if (texture.startsWith('textures/') && isSafePath(texture) && !isOrdinaryTexture(texture)) {
          textures.add(textureStem(texture));
        }
      }
    } catch {
      // An invalid descriptor cannot establish a texture reference.
    }
  }
  return { textures, identifiers };
}

export function createModelAssetFilter(
  direction: ConversionDirection,
  entries: Iterable<[string, Uint8Array]>
): (path: string) => boolean {
  const bedrock = direction === 'bedrock-to-java';
  const modelEntries = bedrock ? Array.from(entries) : [];
  const bindings = getBedrockModelBindings(modelEntries).textures;
  const isModelTexture = (path: string) => isVanillaModelTexture(path) || bindings.has(textureStem(path));
  for (const [path, bytes] of modelEntries) {
    const lower = path.toLowerCase();
    if (!/\.texture_set\.json(?:\.json)?$/.test(lower) || !isModelTexture(lower)) continue;
    const set = parseTextureSetJson(strFromU8(bytes));
    if (!set) continue;
    const dir = lower.slice(0, lower.lastIndexOf('/') + 1);
    for (const ref of [set.color, set.normal, set.mer, set.heightmap]) {
      if (!ref) continue;
      const clean = ref.trim().toLowerCase().replace(/^\.\//, '');
      const candidate = clean.startsWith('textures/') ? clean : dir + clean;
      if (isSafePath(candidate) && !isOrdinaryTexture(candidate)) bindings.add(textureStem(candidate));
    }
  }
  return (path) => {
    const lower = path.toLowerCase();
    if (isOrdinaryTexture(lower)) return false;
    if (isModelTexture(lower)) return true;
    if (bedrock) {
      return isBedrockModelPath(lower) ||
        /^(?:entity|attachables|animations|animation_controllers|render_controllers)\/.+\.json$/.test(lower);
    }
    return isJavaModelPath(lower);
  };
}
