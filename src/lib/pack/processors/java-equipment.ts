import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { isSafePath } from '../security';
import { decodePngToRgbaSync, getPngDimensions, MAX_IMAGE_PIXELS } from './image';
import { getJavaCemBindings } from './model-texture-scope';
import { javaMobSlots } from './same-edition-mob-paths';

// An equipment asset replaces its own slots, not every renderer using its material.
// Resolve direct, single-layer metal aliases only when their stock layout is known.
export function planJavaEquipment(entries: Iterable<[string, Uint8Array]>, format: number,
  read?: (path: string) => Uint8Array | undefined) {
  const blocked = new Set<string>();
  const definitions = new Map<string, boolean>();
  const candidates = new Map<string, string | null>();
  const prefix = format === 42 ? 'models/equipment/' : 'equipment/';
  const models: [string, Uint8Array][] = [];
  for (const [path, bytes] of entries) {
    if (/^assets\/[^/]+\/(?:optifine|mcpatcher)\/cem\/.+\.j[ep]m$/i.test(path)) models.push([path, bytes]);
    const match = /^assets\/([a-z0-9_.-]+)\/(.+)\.json$/.exec(path);
    if (!match?.[2].startsWith(prefix)) continue;
    const item = match[1] === 'minecraft' ? match[2].slice(prefix.length) : '';
    let layers: Record<string, unknown> | undefined;
    try {
      layers = (parseJsonc(strFromU8(bytes)) as { layers?: Record<string, unknown> })?.layers;
      if (!layers || typeof layers !== 'object' || Array.isArray(layers)) layers = undefined;
    } catch {
      // A malformed override cannot establish any of its expected roles.
    }
    const expected = new Set<string>();
    let custom = false;
    const check = (slot: string, texture = item) => {
      expected.add(slot);
      const parts = layers?.[slot];
      const leather = item === 'leather';
      const wolf = item === 'armadillo_scute';
      const overlay = wolf || (leather && (slot !== 'horse_body' || format >= 75));
      const standard = Array.isArray(parts) && parts.length === (overlay ? 2 : 1) && parts.every((layer, i) => {
        const name = texture + (i ? '_overlay' : '');
        if (layer?.texture !== name && layer?.texture !== 'minecraft:' + name) return false;
        const keys = Object.keys(layer).length;
        if (leather && !i) return keys === 2 && layer.dyeable?.color_when_undyed === -6265536 &&
          Object.keys(layer.dyeable).length === 1;
        if (wolf && i) return keys === 2 && !!layer.dyeable && typeof layer.dyeable === 'object' &&
          !Array.isArray(layer.dyeable) && !Object.keys(layer.dyeable).length;
        return item === 'elytra' ? keys === 2 && layer.use_player_texture === true : keys === 1;
      });
      if (!standard) {
        custom = true;
        const base = 'assets/minecraft/textures/entity/equipment/' + slot + '/' + texture;
        blocked.add(base);
        if (overlay) blocked.add(base + '_overlay');
      }
    };
    if (/^(?:leather|iron|gold|diamond|netherite|chainmail|turtle_scute)$/.test(item) || (format >= 69 && item === 'copper')) {
      check('humanoid');
      if (format >= 84) check('humanoid_baby');
      if (item !== 'turtle_scute') {
        check('humanoid_leggings');
        if (item !== 'chainmail') {
          if (format >= 75 || item !== 'netherite') check('horse_body');
          if (format >= 75 && item !== 'leather') check('nautilus_body');
        }
      }
    } else if (item === 'elytra') check('wings');
    else if (item === 'armadillo_scute') check('wolf_body');
    else if (item.endsWith('_carpet') || item === 'trader_llama' || (format >= 84 && item === 'trader_llama_baby')) {
      check('llama_body', item.replace(/_carpet$/, ''));
    } else if (format >= 63 && item.endsWith('_harness')) check('happy_ghast_body');
    else if (format >= 55 && item === 'saddle') {
      for (const type of ['camel', 'donkey', 'horse', 'mule', 'pig', 'skeleton_horse', 'strider', 'zombie_horse']) check(type + '_saddle');
      if (format >= 75) {
        check('nautilus_saddle');
        check('camel_husk_saddle');
      }
    }
    for (const [slot, parts] of Object.entries(layers ?? {})) {
      if (!expected.has(slot)) custom = true;
      if (!Array.isArray(parts) || !/^[a-z_]+$/.test(slot)) continue;
      for (const layer of parts) {
        if (typeof layer?.texture !== 'string') continue;
        const id = /^(?:([a-z0-9_.-]+):)?([a-z0-9_./-]+)$/.exec(layer.texture);
        if (!id || !isSafePath(id[2])) continue;
        const ns = id[1] ?? 'minecraft', name = 'equipment/' + slot + '/' + id[2];
        if (ns === 'minecraft' && javaMobSlots.has(name)) continue; // A different active item may still use it.
        const source = 'assets/' + ns + '/textures/entity/' + name;
        const simple = !candidates.has(source) && /^(iron|gold|diamond)$/.test(item) &&
          /^(humanoid|humanoid_leggings|horse_body)$/.test(slot) && parts.length === 1 && Object.keys(layer).length === 1;
        candidates.set(source, simple ? 'assets/minecraft/textures/entity/equipment/' + slot + '/' + item : null);
      }
    }
    definitions.set(path, custom || !expected.size);
  }
  const aliases = new Map<string, string>();
  if (!candidates.size) return { blocked, aliases, definitions };
  const bindings = getJavaCemBindings(models);
  for (const [stem, target] of candidates) {
    const path = stem + '.png';
    const horse = target?.includes('/horse_body/');
    const custom = target && (bindings.textures.has(stem) || bindings.textures.has(target) ||
      [...bindings.identifiers].some(id => horse ? /^horse(?:_armor)?\d*$/.test(id) : /^(?:armor|player)\d*$/.test(id)));
    const image = target && !custom && !/_[ns]$/.test(stem) && read?.(path);
    const size = image && getPngDimensions(image);
    if (target && image && size && image[24] <= 8 && !(size.width % 64) && size.width * size.height <= MAX_IMAGE_PIXELS &&
        size.height === (horse ? size.width : size.width / 2) && !read?.(path + '.mcmeta') && decodePngToRgbaSync(image)) {
      aliases.set(path, target + '.png');
    } else blocked.add(stem);
  }
  return { blocked, aliases, definitions };
}
