import { strFromU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { isUnsafeObjectKey } from '../security';
import { getPngDimensions } from './image';
import {
  getJavaModernSpriteSheetTarget, getModernJavaToBedrockGuiPath, getBedrockGuiSheetTarget,
  migrateJavaGuiSpritePath, migrateJavaGuiContainerPath, type BedrockSemver,
} from './gui';
import {
  getJavaContainerModernSpriteTarget, getModernJavaContainerToBedrockPath, isMappedContainerSheet,
  migrateJavaContainerSlotPath, hasGuiContainerTarget, isInsetSlotSprite,
} from './container-gui';
import type { GuiImage } from './gui-sheets';

const GUI = 'assets/minecraft/textures/gui/';
const SPRITES = GUI + 'sprites/';
const ATLAS = 'assets/minecraft/atlases/gui.json';

// Exact IDs that entered or left the sampled Java sprite atlas. Unknown
// names can be custom: don't discard a whole directory because of its name.
const SPRITE_LIFETIMES: [number, RegExp, number?][] = [
  [22, /^container\/crafter\/(?:disabled_slot|(?:un)?powered_redstone)$/],
  [18, /^(?:backup\/(?:changes|restore)(?:_highlighted)?|player_list\/(?:make_operator|remove_operator|remove_player)_highlighted)$/, 32],
  [32, /^widget\/scroller_background$/],
  [18, /^container\/bundle\/(?:background|blocked_slot|slot)$/, 42],
  [42, /^(?:tooltip\/(?:background|frame)|hud\/air_empty|container\/(?:bundle\/)?slot_highlight_(?:back|front))$/],
  [42, /^container\/bundle\/(?:bundle_progressbar_(?:border|fill|full)|slot_background)$/],
  [46, /^container\/slot\/(?:brewing_fuel|potion)$/],
  [63, /^(?:dialog\/warning_button(?:_highlighted|_disabled)?|icon\/music_notes|toast\/now_playing)$/],
  [63, /^hud\/locator_bar_(?:arrow_(?:up|down)|background|dot\/(?:bowtie|default_[0-3]))$/],
  [75, /^container\/(?:inventory\/effect_background_ambient|slot\/(?:nautilus_armor(?:_inventory)?|spear))$/],
  [18, /^container\/inventory\/effect_background_small$/, 75],
  [84, /^widget\/preedit$/],
  [88, /^friends\/(?:accept(?:_highlighted)?|background(?:_dark)?|cancel|friends|illustrations_00|list_separator_top|reject(?:_highlighted)?|send_request|toast_background)$/],
  [88, /^(?:friends\/(?:button(?:_disabled|_highlighted)?|loading|remove)|pause_menu\/(?:bug|player_reporting|social_interactions))$/],
  [97, /^widget\/realms_button(?:_disabled|_highlighted)?$/],
  [104, /^friends\/(?:background_light|presence_(?:all|limited|none)|profile(?:_highlighted)?|sort_(?:alphabetical|presence)|tab_(?:focused|selected))$/],
  [104, /^(?:pause_menu\/other_players|recipe_book\/slot_highlight_(?:back|front))$/],
];

function absentSprite(path: string, target: number) {
  // The existing 26.4 migration handles renamed and deleted sprites.
  const id = migrateJavaGuiSpritePath(path, target)?.slice(SPRITES.length, -4);
  return !!id && SPRITE_LIFETIMES.some(([since, pattern, until]) =>
    (target < since || (until !== undefined && target >= until)) && pattern.test(id));
}

function sheet(path: string) {
  return path === GUI + 'icons.png' || path === GUI + 'widgets.png' || path === GUI + 'bars.png' || isMappedContainerSheet(path);
}

function metadataIssue(bytes: Uint8Array, path: string) {
  try {
    const data = parseJsonc(strFromU8(bytes)) as Record<string, any>;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return 'Invalid GUI sprite metadata';
    if (data.animation !== undefined) return 'A static GUI sheet cannot represent a sprite animation';
    const scaling = data.gui?.scaling;
    if (!scaling || scaling.type === 'stretch') return;
    const border = path === SPRITES + 'widget/button_disabled.png' ? 1 : 3;
    if (scaling.type === 'nine_slice' && /^widget\/button(?:_disabled|_highlighted)?\.png$/.test(path.slice(SPRITES.length)) &&
        scaling.width === 200 && scaling.height === 20 && scaling.border === border && !scaling.stretch_inner) return;
    return 'Custom GUI scaling (tile/nine-slice) cannot be baked into this target';
  } catch {
    return 'Invalid GUI sprite metadata';
  }
}

// Resolve the effective source before the main loop releases ZIP entries.
// Only a direct, unambiguous atlas binding can be baked into a static region.
export function planJavaGui(
  files: Record<string, Uint8Array>, root: string, paths: string[], source: number, sourceId: string,
  destination: { packFormat: number; id: string } | { minEngineVersion: BedrockSemver },
  split: boolean, compose: boolean,
) {
  const target = 'packFormat' in destination ? destination.packFormat : undefined;
  const targetId = 'id' in destination ? destination.id : '';
  const skips = new Map<string, string>();
  const aliases = new Map<string, string>();
  const maps = new Map<string, Map<string, GuiImage>>();
  const consumed = new Set<string>();
  const cross = target === undefined;
  const bundled = (path: string) => files[root + path];
  const atlas = bundled(ATLAS);
  const claimed = new Set<string>();
  let blocked = false;
  if (atlas && source >= 18 && (compose || cross)) {
    const reason = 'Custom GUI atlas binding is missing, ambiguous or dynamic. No static replacement selected';
    const selected = new Map<string, string>();
    try {
      const data = parseJsonc(strFromU8(atlas)) as Record<string, any>;
      if (!Array.isArray(data.sources)) throw new Error();
      for (const entry of data.sources) {
        const type = entry.type.replace(/^minecraft:/, '');
        if (type === 'directory' && ((entry.source === 'gui/sprites' && entry.prefix === '') ||
            (entry.source === 'mob_effect' && entry.prefix === 'mob_effect/'))) continue;
        if (type !== 'single') throw new Error();
        const id = (entry.sprite ?? entry.resource).replace(/^minecraft:/, '');
        const role = SPRITES + id + '.png';
        if ('minEngineVersion' in destination) {
          if (id !== 'hud/hotbar' && !getModernJavaToBedrockGuiPath(role, destination.minEngineVersion) &&
              !getModernJavaContainerToBedrockPath(role, destination.minEngineVersion)) continue;
        } else if (!getJavaModernSpriteSheetTarget(role, destination.packFormat) &&
            !getJavaContainerModernSpriteTarget(role, destination.packFormat, targetId)) continue;
        const m = typeof entry.resource === 'string' && /^(?:([a-z0-9_.-]+):)?([a-z0-9_.-]+(?:\/[a-z0-9_.-]+)*)$/.exec(entry.resource);
        const file = m && !m[0].split(/[:/]/).some(part => part === '.' || part === '..' || isUnsafeObjectKey(part))
          ? `assets/${m[1] ?? 'minecraft'}/textures/${m[2]}.png` : undefined;
        claimed.add(role);
        if (file === role && !selected.has(role)) {
          selected.set(role, role);
          continue;
        }
        skips.set(role, 'GUI atlas overrides the default sprite');
        if (!file || !bundled(file) || selected.has(role) || file.startsWith(SPRITES) ||
            /^assets\/minecraft\/textures\/(?:block|item|entity|gui)\//.test(file)) {
          skips.set(ATLAS, reason);
          selected.set(role, '');
        } else selected.set(role, file);
      }
      for (const [role, file] of selected) {
        if (!file || file === role) continue;
        if (aliases.has(file) || skips.has(file)) {
          skips.set(ATLAS, reason);
          skips.set(file, reason);
          aliases.delete(file);
        } else aliases.set(file, role);
      }
    } catch {
      blocked = true;
      skips.set(ATLAS, reason);
    }
    if (!skips.has(ATLAS)) skips.set(ATLAS, 'GUI atlas layout is not portable. Applied direct sprite references only');
  }

  for (const file of paths) {
    if (!file.startsWith(root)) continue;
    const name = file.slice(root.length);
    if (!name.endsWith('.png') && !name.endsWith('.png.mcmeta')) continue;
    const base = name.replace(/(?:_[ns])?\.png(?:\.mcmeta)?$/, '.png');
    const role = aliases.get(base) ?? base;
    if (!role.startsWith(GUI)) continue;
    const sprite = role.startsWith(SPRITES);
    if (sprite && (compose || cross)) {
      if (name === base) claimed.add(role);
      const active = migrateJavaContainerSlotPath(role, source);
      if (active !== role && bundled(active)) {
        skips.set(name, 'GUI slot collision. The active source version takes precedence');
        continue;
      }
    }
    if (target !== undefined && /^container\/villager2?\.png$/.test(role.slice(GUI.length)) &&
        hasGuiContainerTarget(role, source, sourceId) !== hasGuiContainerTarget(role, target, targetId)) {
      skips.set(name, 'Villager GUI layout changed in Java 1.14. No equivalent sheet in this generation');
      continue;
    }
    if (target !== undefined && isMappedContainerSheet(role)) {
      const dest = migrateJavaGuiContainerPath(role, target, targetId);
      if (role !== dest && bundled(dest)) {
        skips.set(name, 'Target GUI sheet already supplied. Its own materials take precedence');
        continue;
      }
    }
    if (target !== undefined && ((!hasGuiContainerTarget(role, target, targetId) && hasGuiContainerTarget(role, source, sourceId)) ||
        (target === 1 && role === GUI + 'bars.png'))) {
      skips.set(name, 'Target Java version has no matching sheet or uses an earlier container layout');
      continue;
    }
    if (cross && blocked && (role === GUI + 'icons.png' || role === GUI + 'widgets.png')) {
      skips.set(name, 'Inactive legacy GUI sheet cannot substitute for a custom GUI atlas');
      continue;
    }
    if (sprite && blocked) {
      skips.set(name, 'Unresolved GUI atlas. No static sprite assumed');
      continue;
    }
    if (sprite && target !== undefined && role.startsWith(SPRITES + 'container/slot/')) {
      const item = migrateJavaContainerSlotPath(role, target);
      if ((target < 13 && item.startsWith('assets/minecraft/textures/item/empty_slot_')) ||
          (target === 1 && item.endsWith('/empty_armor_slot_shield.png'))) {
        skips.set(name, 'No matching empty slot item in target Java version');
        continue;
      }
    }
    if (sprite && target !== undefined && target >= 18) {
      if (!atlas && absentSprite(role, target)) {
        skips.set(name, 'Target Java version has no matching GUI sprite or independent state variant');
        continue;
      }
      const slot = migrateJavaContainerSlotPath(base, target);
      if (slot !== base && (isInsetSlotSprite(base) || isInsetSlotSprite(slot))) {
        const meta = bundled(base + '.mcmeta');
        const issue = meta && metadataIssue(meta, role);
        if (issue) {
          skips.set(name, issue);
          continue;
        }
      }
      if (base !== name && slot !== base && bundled(base) && name.endsWith('.png')) {
        const color = getPngDimensions(bundled(base));
        const map = getPngDimensions(files[file]);
        if (!color || !map || color.width !== map.width || color.height !== map.height) {
          skips.set(name, 'GUI material size differs from the slot color');
          continue;
        }
      }
    }
    if (split && sprite && base !== name && !bundled(base) &&
        (getJavaModernSpriteSheetTarget(role, source) || getJavaContainerModernSpriteTarget(role, source))) {
      skips.set(name, 'Orphaned GUI companion would attach to a different sheet source');
      continue;
    }
    if (!(sprite ? (compose || cross) : sheet(role) && (compose || split || cross))) continue;
    if (name.endsWith('.mcmeta')) {
      const issue = metadataIssue(files[file], role);
      if (issue) skips.set(base, issue);
      skips.set(name, issue ?? 'GUI scaling is implicit in the destination region');
    } else if (name !== base) {
      if (cross || !bundled(base)) {
        skips.set(name, cross ? 'No Bedrock UI material target for a Java GUI map' : 'Missing GUI color for material');
      } else {
        const layers = maps.get(base) ?? new Map<string, GuiImage>();
        layers.set(name.slice(-6, -4), { sourcePath: file, bytes: files[file] });
        maps.set(base, layers);
        consumed.add(name);
      }
    }
  }
  for (const [color, layers] of maps) {
    const role = aliases.get(color) ?? color;
    if (target !== undefined && !skips.has(color) && (!role.startsWith(SPRITES) || getJavaModernSpriteSheetTarget(role, target) ||
        getJavaContainerModernSpriteTarget(role, target, targetId))) continue;
    for (const file of layers.values()) skips.set(file.sourcePath.slice(root.length), 'GUI material has no compatible color target');
  }
  return { aliases, skips, maps, consumed, claimed };
}

// These logical sizes are the Bedrock UI JSON contract, not PNG pixels.
export function incompatibleUiSizing(path: string, bytes: Uint8Array) {
  if (!path.startsWith('textures/ui/')) return false;
  const image = path.slice(0, -5) + '.png';
  const panel = image === 'textures/ui/dialog_background_opaque.png';
  const cell = /^textures\/ui\/cell_image(?:_normal)?\.png$/.test(image);
  if (!panel && !cell && !getBedrockGuiSheetTarget(image, 15)) return false;
  try {
    const meta = parseJsonc(strFromU8(bytes)) as Record<string, unknown>;
    if (/^textures\/ui\/hotbar_(?:start|end)_cap\.png$/.test(image)) {
      return !Array.isArray(meta.base_size) || meta.base_size.length !== 2 ||
        meta.base_size[0] !== 1 || meta.base_size[1] !== 22 || !Array.isArray(meta.nineslice_size) ||
        meta.nineslice_size.length !== 4 || !meta.nineslice_size.every(n => n === 1);
    }
    if (!panel && !cell) return meta.base_size !== undefined || meta.nineslice_size !== undefined;
    const size = panel ? 16 : 5;
    return !Array.isArray(meta.base_size) || meta.base_size.length !== 2 ||
      !meta.base_size.every(n => n === size) || meta.nineslice_size !== (panel ? 4 : 1);
  } catch {
    return true;
  }
}
