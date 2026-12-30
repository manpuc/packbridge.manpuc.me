import { getActiveMappings, getFallbackMappings } from '../rules';
import { isUnsafeObjectKey } from '../security';
import { parseJsonc } from '../metadata';
import { compareBedrockVersion, type BedrockSemver } from './gui';
import {
  java113Events, java112Events, java18ToBedrock, bedrockToJava18, javaResourceEvents, resourceEvents,
  java19Events, java18Events, originalJava18Case,
} from './sound-events';

const EXTRA_JAVA_TO_BEDROCK_EVENTS: Record<string, string> = {
  'entity.fishing_bobber.retrieve': 'random.bowhit',
};

const VALID_BEDROCK_CATEGORIES = new Set([
  'ambient', 'block', 'bottle', 'bucket', 'hostile',
  'music', 'neutral', 'player', 'record', 'ui', 'weather',
]);

const VALID_JAVA18_CATEGORIES = new Set([
  'master', 'music', 'record', 'weather', 'block',
  'hostile', 'neutral', 'player', 'ambient',
]);

const HOSTILE_MOBS = new Set([
  'blaze', 'bogged', 'breeze', 'cave_spider', 'creaking', 'creeper', 'drowned',
  'elder_guardian', 'elderguardian', 'ender_dragon', 'enderdragon', 'enderman',
  'endermen', 'endermite', 'evocation_fangs', 'evocation_illager', 'evoker',
  'evoker_fangs', 'ghast', 'guardian', 'hoglin', 'husk', 'illusioner',
  'magma_cube', 'magmacube', 'phantom', 'piglin', 'piglin_brute', 'pillager',
  'ravager', 'shulker', 'silverfish', 'skeleton', 'slime', 'spider', 'stray',
  'vex', 'vindicator', 'warden', 'witch', 'wither', 'wither_skeleton', 'zoglin',
  'zombie', 'zombie_nautilus', 'zombie_villager', 'zombified_piglin', 'pigzombie',
  'zombiepig', 'parched', 'camel_husk',
]);

const PLAYER_RANDOM_EVENTS = new Set([
  'random.eat', 'random.burp', 'random.levelup', 'random.orb', 'random.break',
  'random.bow', 'random.bowhit', 'random.pop', 'random.swim', 'random.splash',
  'random.totem', 'random.hurt',
]);

const BLOCK_RANDOM_EVENTS = new Set([
  'random.glass', 'random.lever_click', 'random.wood_click',
  'random.fizz', 'random.explode', 'random.fuse', 'random.potion.brewed',
]);

const BLOCK_BEDROCK_PREFIXES = [
  'block.', 'dig.', 'step.', 'hit.', 'place.', 'fall.', 'break.',
  'open.', 'close.', 'open_door.', 'close_door.', 'open_trapdoor.',
  'click_on.', 'click_off.', 'note.', 'tile.', 'use.', 'fire.', 'liquid.',
  'portal.', 'beacon.', 'conduit.', 'crafter.', 'drip.', 'cauldron_drip.',
  'respawn_anchor.', 'smithing_table.', 'trial_spawner.', 'vault.',
  'random.chest', 'random.enderchest', 'random.shulkerbox', 'random.anvil', 'random.door_',
];

const AUDIO_EXT_RE = /\.(ogg|fsb|wav|mp3)$/i;

function isPlainObject(v: unknown): v is Record<string, any> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function normalizeEventKey(raw: string): string {
  return raw.trim().replace(/^minecraft:/i, '').toLowerCase();
}

function isValidJavaEventKey(key: string): boolean {
  if (!key || isUnsafeObjectKey(key)) return false;
  if (!/^[a-z0-9/._-]+$/.test(key)) return false;
  if (key.startsWith('/') || key.endsWith('/') || key.includes('//')) return false;
  return !key.split('/').some(seg => seg === '.' || seg === '..');
}

interface SoundReferences {
  file?: (name: string) => string;
  warn?: (message: string) => void;
}

const UNSUPPORTED_ENTRY = 'Skipped unsupported sound type, path, namespace or unresolved event';
const CUSTOM_EVENT = 'Preserved sound definition; automatic playback on target is not verified';
const EVENT_COLLISION = 'Multiple sound events map to one target; preferred the source-version event or merged aliases';

function eventIndexOf(parsed: Record<string, unknown>, refs?: SoundReferences) {
  const index = new Map<string, Record<string, any>>();
  for (const [raw, entry] of Object.entries(parsed)) {
    const key = normalizeEventKey(raw);
    if (!isValidJavaEventKey(key) || !isPlainObject(entry)) {
      refs?.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }
    if (index.has(key)) {
      refs?.warn?.(EVENT_COLLISION);
      if (raw !== key) continue;
    }
    index.set(key, entry);
  }
  return index;
}

function normalizeSoundPath(raw: unknown, source: 'java' | 'bedrock', refs?: SoundReferences): string | null {
  if (typeof raw !== 'string') return null;
  let p = raw.trim().replace(/\\/g, '/');
  if (!p) return null;

  const colonIdx = p.indexOf(':');
  if (colonIdx !== -1) {
    const ns = p.slice(0, colonIdx).toLowerCase();
    if (ns !== 'minecraft') return null;
    p = p.slice(colonIdx + 1);
  }

  p = p.replace(/^(?:\.\/|\/)+/, '').replace(AUDIO_EXT_RE, '').toLowerCase();
  // Java file IDs are relative to the namespace's sounds directory. Only
  // Bedrock definitions include the pack-relative sounds/ root in the name.
  if (source === 'bedrock') p = p.replace(/^sounds\//, '');
  if (!p || p.endsWith('/') || p.includes('//') || !/^[a-z0-9/._-]+$/.test(p)) return null;
  if (p.split('/').some(seg => seg === '.' || seg === '..')) return null;
  return refs?.file?.(p) ?? p;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

function normalizePositiveNumber(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) return round4(val);
  if (Array.isArray(val) && val.length > 0) {
    const nums = val.map(Number).filter(n => Number.isFinite(n) && n > 0);
    if (nums.length > 0) return round4(nums.reduce((a, b) => a + b, 0) / nums.length);
  }
  return null;
}

function lookupJavaToBedrockEvent(ev: string, bedrockId?: string): string | undefined {
  if (bedrockId === '1.26.70' && /^entity\.painting\.(break|place)$/.test(ev)) return ev.replace('entity.', 'block.');
  if (resourceEvents.has(ev)) return resourceEvents.get(ev);
  const active = getActiveMappings();
  if (active.sounds_java_to_bedrock && Object.hasOwn(active.sounds_java_to_bedrock, ev)) {
    return active.sounds_java_to_bedrock[ev];
  }
  const fallback = getFallbackMappings();
  if (fallback.sounds_java_to_bedrock && Object.hasOwn(fallback.sounds_java_to_bedrock, ev)) {
    return fallback.sounds_java_to_bedrock[ev];
  }
  return Object.hasOwn(EXTRA_JAVA_TO_BEDROCK_EVENTS, ev) ? EXTRA_JAVA_TO_BEDROCK_EVENTS[ev] : undefined;
}

function lookupBedrockToJavaEvent(ev: string, bedrockId?: string): string | undefined {
  if (bedrockId === '1.26.70' && /^block\.painting\.(break|place)$/.test(ev)) return ev.replace('block.', 'entity.');
  if (javaResourceEvents.has(ev)) return javaResourceEvents.get(ev);
  const active = getActiveMappings();
  if (active.sounds_bedrock_to_java && Object.hasOwn(active.sounds_bedrock_to_java, ev)) {
    return active.sounds_bedrock_to_java[ev];
  }
  const fallback = getFallbackMappings();
  if (fallback.sounds_bedrock_to_java && Object.hasOwn(fallback.sounds_bedrock_to_java, ev)) {
    return fallback.sounds_bedrock_to_java[ev];
  }
  return undefined;
}

function upgradeJava18EventToBedrock(ev: string): string {
  if (ev.startsWith('records.')) return `record.${ev.slice('records.'.length)}`;
  if (ev === 'gui.button.press') return 'random.click';
  if (ev === 'game.tnt.primed' || ev === 'creeper.primed') return 'random.fuse';
  if (ev === 'game.neutral.hurt' || ev === 'game.hostile.hurt') return 'random.hurt';
  if (ev === 'game.neutral.die' || ev === 'game.hostile.die') return 'game.player.die';
  return java18ToBedrock.get(ev) ?? ev;
}

export function isPre116ModernJavaSounds(packFormat?: number, versionId?: string): boolean {
  return packFormat === 4 || (packFormat === 5 && typeof versionId === 'string' && /^1\.15(?:\.|$)/.test(versionId));
}

// 1.12–1.16 resource packs use a flat root. The 1.17 layout is unverified.
export function flatBedrockSounds(engine: BedrockSemver) {
  return compareBedrockVersion(engine, [1, 17, 0]) < 0;
}

// The generated table can contain a modern counterpart even if the target
// release has no trigger for it. Retain the pack's definition with a warning.
export function missingBedrockTrigger(id: string, engine: BedrockSemver) {
  if (/^(block\.painting|mob\.puffer_fish)\./.test(id)) return engine.join('.') !== '1.26.70';
  return /^(mob\.glow_squid\.|mob\.squid\.ink_squirt$)/.test(id) && compareBedrockVersion(engine, [1, 18, 0]) < 0;
}

function missingJavaTrigger(id: string, format: number) {
  return (format < 7 && id.startsWith('entity.glow_squid.')) ||
    (format < 4 && /^(entity\.puffer_fish\.|entity\.squid\.squirt$)/.test(id)) ||
    (format === 1 && /^(block\.painting\.|mob\.cow\.milk$|mob\.horse\.eat$|ambient\.weather\.lightning\.impact$)/.test(id));
}

function upgradeJava112EventTo113(ev: string): string {
  if (ev.startsWith('record.')) return `music_disc.${ev.slice('record.'.length)}`;
  if (ev.startsWith('block.note.')) return `block.note_block.${ev.slice('block.note.'.length)}`;
  if (ev.startsWith('entity.zombie_pig.')) return `entity.zombified_piglin.${ev.slice('entity.zombie_pig.'.length)}`;
  return java113Events.get(ev) ?? ev;
}

function downgradeJava113EventTo112(ev: string): string {
  if (ev.startsWith('music_disc.')) return `record.${ev.slice('music_disc.'.length)}`;
  if (ev.startsWith('block.note_block.')) return `block.note.${ev.slice('block.note_block.'.length)}`;
  if (ev.startsWith('entity.zombified_piglin.')) return `entity.zombie_pig.${ev.slice('entity.zombified_piglin.'.length)}`;
  if (ev.startsWith('entity.zombie_pigman.')) return `entity.zombie_pig.${ev.slice('entity.zombie_pigman.'.length)}`;
  return java112Events.get(ev) ?? ev;
}

function bedrockEventToJava18(ev: string): string {
  if (ev.startsWith('record.')) return `records.${ev.slice('record.'.length)}`;
  return bedrockToJava18.get(ev) ?? ev;
}

function inferBedrockCategory(bedrockEvent: string, javaEvent: string, explicitCategory?: unknown): string {
  if (typeof explicitCategory === 'string') {
    const lower = explicitCategory.toLowerCase();
    if (VALID_BEDROCK_CATEGORIES.has(lower)) return lower;
  }
  const ev = bedrockEvent || javaEvent;
  if (ev.startsWith('record.') || javaEvent.startsWith('music_disc.') || javaEvent.startsWith('records.')) return 'record';
  if (ev.startsWith('music.') || javaEvent.startsWith('music.')) return 'music';
  if (ev.startsWith('ambient.weather.') || javaEvent.startsWith('weather.')) return 'weather';
  if (ev.startsWith('ambient.') || javaEvent.startsWith('ambient.')) return 'ambient';
  if (ev.startsWith('ui.') || ev === 'random.click' || ev.startsWith('random.toast') || javaEvent.startsWith('ui.')) return 'ui';
  if (ev.startsWith('bucket.') || javaEvent.startsWith('item.bucket.')) return 'bucket';
  if (
    ev.startsWith('bottle.') || ev === 'random.drink' || ev === 'random.drink_honey' ||
    ev.startsWith('ominous_bottle.') || javaEvent.startsWith('item.bottle.') ||
    javaEvent.startsWith('item.honey_bottle.') || javaEvent.startsWith('item.ominous_bottle.')
  ) {
    return 'bottle';
  }
  if (
    ev.startsWith('game.player.') || ev.startsWith('mob.player.') || ev.startsWith('entity.player.') ||
    ev.startsWith('damage.') || ev.startsWith('armor.') || ev.startsWith('crossbow.') ||
    ev.startsWith('elytra.') || ev.startsWith('mace.') || ev.startsWith('brush.') ||
    ev.startsWith('bundle.') || ev.startsWith('horn.') || ev.startsWith('item.') ||
    javaEvent.startsWith('item.') || PLAYER_RANDOM_EVENTS.has(ev)
  ) {
    return 'player';
  }
  if (javaEvent.startsWith('block.') || BLOCK_RANDOM_EVENTS.has(ev) || BLOCK_BEDROCK_PREFIXES.some(p => ev.startsWith(p))) {
    return 'block';
  }
  const parts = ev.split('.');
  const jParts = javaEvent.split('.');
  if (
    (parts[0] === 'mob' && HOSTILE_MOBS.has(parts[1] || '')) ||
    (jParts[0] === 'entity' && HOSTILE_MOBS.has(jParts[1] || ''))
  ) {
    return 'hostile';
  }
  return 'neutral';
}

function inferJava18Category(bedrockCategory: unknown, bedrockEvent: string, javaEvent = bedrockEvent): string {
  if (typeof bedrockCategory === 'string') {
    const lower = bedrockCategory.toLowerCase();
    if (lower === 'ui') return 'master';
    if (lower === 'bucket' || lower === 'bottle') return 'player';
    if (VALID_JAVA18_CATEGORIES.has(lower)) return lower;
  }
  const inferred = inferBedrockCategory(bedrockEvent, javaEvent);
  if (inferred === 'ui') return 'master';
  if (inferred === 'bucket' || inferred === 'bottle') return 'player';
  return VALID_JAVA18_CATEGORIES.has(inferred) ? inferred : 'neutral';
}

function soundEntryKey(entry: unknown): string {
  if (typeof entry === 'string') return entry;
  if (isPlainObject(entry) && typeof entry.name === 'string') return entry.name;
  return '';
}

function mergeSoundEntries(existing: unknown[], incoming: unknown[]): unknown[] {
  const seen = new Set(existing.map(soundEntryKey));
  const merged = [...existing];
  for (const item of incoming) {
    const key = soundEntryKey(item);
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(item);
    }
  }
  return merged;
}

function upsertEventEntry(
  store: Record<string, any>,
  primaryWritten: Set<string>,
  key: string,
  isPrimary: boolean,
  incomingSounds: unknown[],
  buildEntry: () => Record<string, any>,
  onMerge?: (existing: Record<string, any>) => void
): void {
  const existing = store[key];
  if (existing) {
    if (primaryWritten.has(key) && !isPrimary) return;
    if (isPrimary && !primaryWritten.has(key)) {
      primaryWritten.add(key);
    } else {
      if (Array.isArray(existing.sounds) && incomingSounds.length > 0) {
        existing.sounds = mergeSoundEntries(existing.sounds, incomingSounds);
      }
      onMerge?.(existing);
      return;
    }
  } else if (isPrimary) {
    primaryWritten.add(key);
  }
  store[key] = buildEntry();
}

interface ResolvedJavaSounds {
  sounds: unknown[];
  maxDistance?: number;
}

const MAX_RESOLVED_SOUNDS = 256;
const MAX_EVENT_RESOLVE_STEPS = 512;

function resolveJavaSoundEntries(
  eventIndex: Map<string, Record<string, any>>,
  normKey: string,
  visited: Set<string>,
  state: SoundReferences & { steps: number },
  budget = MAX_RESOLVED_SOUNDS
): ResolvedJavaSounds {
  if (!normKey || isUnsafeObjectKey(normKey) || visited.has(normKey) || budget <= 0 || state.steps >= MAX_EVENT_RESOLVE_STEPS) {
    state.warn?.(UNSUPPORTED_ENTRY);
    return { sounds: [] };
  }
  state.steps++;
  const data = eventIndex.get(normKey);
  if (!data || !Array.isArray(data.sounds)) {
    state.warn?.(UNSUPPORTED_ENTRY);
    return { sounds: [] };
  }

  visited.add(normKey);
  const out: unknown[] = [];
  let maxDist: number | undefined;

  for (const s of data.sounds) {
    if (out.length >= budget) {
      state.warn?.('Sound event expansion limit reached');
      break;
    }
    if (typeof s === 'string') {
      const clean = normalizeSoundPath(s, 'java', state);
      if (clean) out.push(`sounds/${clean}`);
      else state.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }
    if (!isPlainObject(s) || (s.type !== undefined && s.type !== 'file' && s.type !== 'sound' && s.type !== 'event')) {
      state.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }

    if (s.type === 'event') {
      if (typeof s.name !== 'string') continue;
      const targetNorm = normalizeEventKey(s.name);
      if (!targetNorm) continue;
      const sub = resolveJavaSoundEntries(eventIndex, targetNorm, visited, state, budget - out.length);
      if (sub.maxDistance !== undefined) {
        maxDist = maxDist === undefined ? sub.maxDistance : Math.max(maxDist, sub.maxDistance);
      }
      const mulVol = normalizePositiveNumber(s.volume);
      const mulPitch = normalizePositiveNumber(s.pitch);
      const extWeight = typeof s.weight === 'number' && Number.isFinite(s.weight) && s.weight >= 1 ? Math.round(s.weight) : undefined;
      const extStream = typeof s.stream === 'boolean' ? s.stream : undefined;

      for (const item of sub.sounds) {
        if (out.length >= budget) break;
        if (typeof item === 'string') {
          if (mulVol !== null || mulPitch !== null || extWeight !== undefined || extStream !== undefined) {
            const obj: Record<string, any> = { name: item };
            if (mulVol !== null) obj.volume = mulVol;
            if (mulPitch !== null) obj.pitch = mulPitch;
            if (extWeight !== undefined) obj.weight = extWeight;
            if (extStream !== undefined) obj.stream = extStream;
            out.push(obj);
          } else {
            out.push(item);
          }
        } else if (isPlainObject(item)) {
          const obj: Record<string, any> = { ...item };
          if (mulVol !== null) obj.volume = round4((typeof obj.volume === 'number' ? obj.volume : 1) * mulVol);
          if (mulPitch !== null) obj.pitch = round4((typeof obj.pitch === 'number' ? obj.pitch : 1) * mulPitch);
          if (extWeight !== undefined && obj.weight === undefined) obj.weight = extWeight;
          if (extStream !== undefined && obj.stream === undefined) obj.stream = extStream;
          out.push(obj);
        }
      }
      continue;
    }

    const clean = normalizeSoundPath(s.name, 'java', state);
    if (!clean) {
      state.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }

    if (typeof s.attenuation_distance === 'number' && Number.isFinite(s.attenuation_distance) && s.attenuation_distance >= 1) {
      const dist = Math.round(s.attenuation_distance);
      if (dist !== 16) maxDist = maxDist === undefined ? dist : Math.max(maxDist, dist);
    }

    const obj: Record<string, any> = { name: `sounds/${clean}` };
    const vol = normalizePositiveNumber(s.volume);
    const pitch = normalizePositiveNumber(s.pitch);
    if (vol !== null) obj.volume = vol;
    if (pitch !== null) obj.pitch = pitch;
    if (typeof s.weight === 'number' && Number.isFinite(s.weight) && s.weight >= 1) obj.weight = Math.round(s.weight);
    if (typeof s.stream === 'boolean') obj.stream = s.stream;
    if (typeof s.is3D === 'boolean') obj.is3D = s.is3D;

    out.push(Object.keys(obj).length === 1 ? obj.name : obj);
  }

  visited.delete(normKey);
  return { sounds: out, maxDistance: maxDist };
}

/**
 * Converts Java Edition sounds.json to Bedrock Edition sound_definitions.json
 */
export function javaToBedrockSounds(
  jsonContent: string,
  options?: SoundReferences & { sourcePackFormat?: number; targetBedrockMinEngine?: BedrockSemver }
): string | null {
  let parsed: unknown;
  try {
    parsed = parseJsonc(jsonContent);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  const eventIndex = eventIndexOf(parsed, options);

  const sourcePackFormat = options?.sourcePackFormat;
  const targetBedrockId = options?.targetBedrockMinEngine?.join('.');
  const definitions: Record<string, any> = Object.create(null);
  const primaryWritten = new Set<string>();

  for (const [normalizedKey, data] of eventIndex) {
    const resolved = resolveJavaSoundEntries(eventIndex, normalizedKey, new Set(), { ...options, steps: 0 });
    if (resolved.sounds.length === 0) {
      options?.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }
    if (data.replace === false) options?.warn?.('Bedrock definitions cannot preserve Java replace:false layering');

    let lookupKey = normalizedKey;
    let mappedEvent: string;
    if (sourcePackFormat === 1) {
      const upgraded = upgradeJava18EventToBedrock(normalizedKey);
      mappedEvent = lookupJavaToBedrockEvent(upgraded) || upgraded;
      if (!lookupBedrockToJavaEvent(mappedEvent)) options?.warn?.(CUSTOM_EVENT);
    } else {
      if (sourcePackFormat !== undefined && sourcePackFormat <= 3) {
        lookupKey = upgradeJava112EventTo113(normalizedKey);
      } else if (lookupKey.startsWith('entity.zombie_pigman.')) {
        lookupKey = `entity.zombified_piglin.${lookupKey.slice('entity.zombie_pigman.'.length)}`;
      }
      const mapped = lookupJavaToBedrockEvent(lookupKey, targetBedrockId);
      mappedEvent = mapped || lookupKey;
      if (!mapped) options?.warn?.(CUSTOM_EVENT);
      // Mojang bedrock-samples v1.26.70.3, resource_pack/sounds.json, entity_sounds.
      if (options?.targetBedrockMinEngine && compareBedrockVersion(options.targetBedrockMinEngine, [1, 26, 70]) >= 0) {
        if (lookupKey === 'entity.experience_bottle.throw' || lookupKey === 'entity.lingering_potion.throw') {
          mappedEvent = 'entity.potion.throw';
        } else if (lookupKey === 'entity.splash_potion.throw') {
          mappedEvent = lookupKey;
        }
      }
    }

    if (isUnsafeObjectKey(mappedEvent) || /[\r\n\0]/.test(mappedEvent)) continue;
    if (options?.targetBedrockMinEngine && missingBedrockTrigger(mappedEvent, options.targetBedrockMinEngine)) {
      options.warn?.(CUSTOM_EVENT);
    }

    const canonicalJava = lookupBedrockToJavaEvent(mappedEvent, targetBedrockId);
    // A new 1.13 spelling can still point to a many-to-one fallback. Don't
    // overwrite the distinct old event when the canonical action is present.
    if (sourcePackFormat === 2 || sourcePackFormat === 3) {
      const canonicalOld = canonicalJava && downgradeJava113EventTo112(canonicalJava);
      if (canonicalOld && canonicalJava !== lookupKey && eventIndex.has(canonicalOld) &&
          (java113Events.has(normalizedKey) || java113Events.has(canonicalOld))) {
        mappedEvent = normalizedKey;
        options?.warn?.(CUSTOM_EVENT);
      }
    }
    const laterAlias = sourcePackFormat !== undefined && sourcePackFormat <= 3 && java112Events.has(normalizedKey);
    const native18 = sourcePackFormat === 1 && bedrockToJava18.get(mappedEvent);
    const isPrimary = native18 ? native18 === normalizedKey :
      !laterAlias && (canonicalJava === lookupKey || (!canonicalJava && mappedEvent === normalizedKey));
    if (definitions[mappedEvent]) options?.warn?.(EVENT_COLLISION);

    upsertEventEntry(
      definitions,
      primaryWritten,
      mappedEvent,
      isPrimary,
      resolved.sounds,
      () => {
        const def: Record<string, any> = {
          category: inferBedrockCategory(mappedEvent, lookupKey, data.category),
          sounds: resolved.sounds,
        };
        if (resolved.maxDistance !== undefined) def.max_distance = resolved.maxDistance;
        return def;
      },
      (existing) => {
        if (resolved.maxDistance !== undefined && existing.max_distance === undefined) {
          existing.max_distance = resolved.maxDistance;
        }
      }
    );
  }

  if (!Object.keys(definitions).length) {
    options?.warn?.('No supported sound definitions');
    return null;
  }
  if (options?.targetBedrockMinEngine && flatBedrockSounds(options.targetBedrockMinEngine)) {
    return JSON.stringify(definitions, null, 2);
  }

  return JSON.stringify({
    format_version: '1.14.0',
    sound_definitions: definitions,
  }, null, 2);
}

// The root sounds.json selects *definitions*. It is neither a second definitions
// file nor an audio path list. Resolve all bindings against the original index
// before replacing any defaults (two actions can even exchange definitions).
function bindBedrockTriggers(
  definitions: Map<string, Record<string, any>>, root: string, options: SoundReferences & { sourceBedrockId?: string }
) {
  let data: any;
  try {
    data = parseJsonc(root);
  } catch {
    options.warn?.('Invalid Bedrock sound trigger JSON');
    return;
  }
  const index = new Map(definitions);
  const unresolved = new Set<string>();
  const entities = data?.entity_sounds?.entities;
  const groups: [any, Record<string, string>][] = [
    [entities?.zombie, { ambient: 'mob.zombie.say', hurt: 'mob.zombie.hurt', death: 'mob.zombie.death', step: 'mob.zombie.step' }],
    [entities?.ghast, { hurt: 'mob.ghast.scream', warn: 'mob.ghast.charge', shoot: 'mob.ghast.fireball' }],
    [entities?.skeleton_horse, { hurt: 'mob.horse.skeleton.hit' }],
    [entities?.lightning_bolt, { thunder: 'ambient.weather.thunder', explode: 'ambient.weather.lightning.impact' }],
    [data?.individual_event_sounds, { milk: 'mob.cow.milk', remedy: 'mob.zombie.remedy', unfect: 'mob.zombie.unfect' }],
  ];
  if (options.sourceBedrockId === '1.26.70') {
    groups.push([data?.block_sounds?.painting, { place: 'block.painting.place', break: 'block.painting.break' }]);
  }

  for (const [group, roles] of groups) {
    if (!isPlainObject(group?.events)) continue;
    for (const [action, role] of Object.entries(roles)) {
      if (!Object.hasOwn(group.events, action)) continue;
      const entry = group.events[action];
      const id = typeof entry === 'string' ? entry : entry?.sound;
      const source = typeof id === 'string' ? index.get(normalizeEventKey(id)) : null;
      // A missing or conditional override should not activate a dormant default.
      definitions.delete(role);
      if (group.variants !== undefined || !source || !Array.isArray(source.sounds) || !source.sounds.length ||
          (entry?.volume ?? group.volume) === 0) {
        unresolved.add(role);
        options.warn?.('Unresolved, muted or conditional Bedrock sound trigger; no substitute selected');
        continue;
      }
      const controls: Record<string, number> = {};
      for (const field of ['volume', 'pitch']) {
        const factor = entry?.[field] ?? group[field];
        if (factor === undefined || factor === 1) continue;
        if (typeof factor === 'number' && factor > 0 && Number.isFinite(factor)) controls[field] = factor;
        else options.warn?.('Bedrock trigger ranges and expressions cannot be represented exactly');
      }
      const sounds = source.sounds.map((s: unknown) => {
        if (!Object.keys(controls).length) return s;
        const item: Record<string, unknown> | null = typeof s === 'string' ? { name: s } : isPlainObject(s) ? { ...s } : null;
        if (!item) return s;
        for (const [key, factor] of Object.entries(controls)) {
          item[key] = round4((normalizePositiveNumber(item[key]) ?? 1) * factor);
        }
        return item;
      });
      definitions.set(role, { ...source, sounds });
    }
  }
  return unresolved;
}

/** Converts Bedrock Edition sound_definitions.json to Java Edition sounds.json. */
export function bedrockToJavaSounds(
  jsonContent: string,
  options?: SoundReferences & { targetPackFormat?: number; targetVersionId?: string; sourceBedrockId?: string; root?: string }
): string | null {
  let bedrockData: unknown;
  try {
    bedrockData = parseJsonc(jsonContent);
  } catch {
    return null;
  }
  if (!isPlainObject(bedrockData)) return null;

  let definitions: Record<string, any>;
  if (Object.hasOwn(bedrockData, 'sound_definitions')) {
    if (!isPlainObject(bedrockData.sound_definitions)) return null;
    definitions = bedrockData.sound_definitions;
  } else if (Object.hasOwn(bedrockData, 'format_version')) {
    definitions = {};
  } else {
    definitions = bedrockData;
  }

  const index = eventIndexOf(definitions, options);
  const unresolved = options?.root === undefined ? undefined : bindBedrockTriggers(index, options.root, options);
  const targetPackFormat = options?.targetPackFormat;
  const javaData: Record<string, any> = Object.create(null);
  const primaryWritten = new Set<string>();

  for (const [normBedrock, data] of index) {
    if (!Array.isArray(data.sounds)) {
      options?.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }

    let attenuationDistance: number | undefined;
    if (
      (targetPackFormat ?? 46) >= 3 &&
      typeof data.max_distance === 'number' &&
      Number.isFinite(data.max_distance) &&
      data.max_distance >= 1 &&
      Math.round(data.max_distance) !== 16
    ) {
      attenuationDistance = Math.round(data.max_distance);
    }

    const jSounds = data.sounds
      .map((s: any) => {
        if (typeof s === 'string') {
          const clean = normalizeSoundPath(s, 'bedrock', options);
          if (!clean) return null;
          return attenuationDistance !== undefined ? { name: clean, attenuation_distance: attenuationDistance } : clean;
        }
        if (!isPlainObject(s) || (s.type !== undefined && s.type !== 'file' && s.type !== 'sound')) return null;
        const cleanName = normalizeSoundPath(s.name, 'bedrock', options);
        if (!cleanName) return null;
        const newObj: Record<string, any> = { name: cleanName };
        const vol = s.volume !== undefined && s.volume !== null ? normalizePositiveNumber(s.volume) : null;
        const pitch = s.pitch !== undefined && s.pitch !== null ? normalizePositiveNumber(s.pitch) : null;
        if (vol !== null) newObj.volume = vol;
        if (pitch !== null) newObj.pitch = pitch;
        if (typeof s.weight === 'number' && Number.isFinite(s.weight) && s.weight >= 1) newObj.weight = Math.round(s.weight);
        if (typeof s.stream === 'boolean') newObj.stream = s.stream;
        if (attenuationDistance !== undefined) newObj.attenuation_distance = attenuationDistance;
        return newObj;
      })
      .filter(Boolean);

    if (jSounds.length !== data.sounds.length || jSounds.length === 0) options?.warn?.(UNSUPPORTED_ENTRY);
    if (jSounds.length === 0) continue;

    let mappedEvent: string;
    let modernJava: string | undefined;
    if (targetPackFormat === 1) {
      mappedEvent = originalJava18Case(bedrockEventToJava18(normBedrock));
      if (!lookupBedrockToJavaEvent(normBedrock)) options?.warn?.(CUSTOM_EVENT);
    } else {
      const mapped = lookupBedrockToJavaEvent(normBedrock, options?.sourceBedrockId);
      if (!mapped) options?.warn?.(CUSTOM_EVENT);
      modernJava = (mapped || normBedrock).toLowerCase();
      if (targetPackFormat !== undefined && targetPackFormat <= 3) {
        mappedEvent = downgradeJava113EventTo112(modernJava);
      } else if (
        isPre116ModernJavaSounds(targetPackFormat, options?.targetVersionId) &&
        modernJava.startsWith('entity.zombified_piglin.')
      ) {
        mappedEvent = `entity.zombie_pigman.${modernJava.slice('entity.zombified_piglin.'.length)}`;
      } else {
        mappedEvent = modernJava;
      }
    }

    if (targetPackFormat && missingJavaTrigger(mappedEvent, targetPackFormat)) options?.warn?.(CUSTOM_EVENT);
    if (!isValidJavaEventKey(mappedEvent.toLowerCase())) {
      options?.warn?.(UNSUPPORTED_ENTRY);
      continue;
    }
    if (javaData[mappedEvent]) options?.warn?.(EVENT_COLLISION);

    // An alias already spelled like a legacy target must compete with the
    // Bedrock event for that action, not with the literal Java 1.12 name.
    const canonical = modernJava === undefined ? java18ToBedrock.get(mappedEvent.toLowerCase())
      : lookupJavaToBedrockEvent(
        (targetPackFormat ?? 46) <= 3 ? upgradeJava112EventTo113(modernJava) : modernJava, options?.sourceBedrockId
      );
    if (canonical && unresolved?.has(canonical)) continue;
    const targetAlias = modernJava === normBedrock && normBedrock.startsWith('entity.') &&
      canonical && canonical !== normBedrock && index.has(canonical);
    const isPrimary = canonical === normBedrock || (modernJava === undefined ? !canonical : modernJava === normBedrock && !targetAlias);

    upsertEventEntry(
      javaData,
      primaryWritten,
      mappedEvent,
      isPrimary,
      jSounds,
      () => {
        const entry: Record<string, any> = { replace: true };
        if (targetPackFormat === 1) {
          entry.category = inferJava18Category(data.category, normBedrock);
        }
        entry.sounds = jSounds;
        return entry;
      }
    );
  }

  if (!Object.keys(javaData).length) {
    options?.warn?.('No supported sound definitions');
    return null;
  }
  return JSON.stringify(javaData, null, 2);
}

/**
 * Migrates Java Edition sounds.json event names and categories across Java pack formats
 */
export function migrateJavaSounds(
  jsonContent: string,
  sourcePackFormat: number,
  targetPackFormat: number,
  options?: SoundReferences & { sourceVersionId?: string; targetVersionId?: string; otherNamespace?: boolean }
): string | null {
  let parsed: unknown;
  try {
    parsed = parseJsonc(jsonContent);
  } catch {
    return null;
  }
  if (!isPlainObject(parsed)) return null;

  const toModernAndTarget = (rawKey: string): { modernKey: string; targetKey: string } => {
    const k = normalizeEventKey(rawKey);
    let modernKey: string;
    if (sourcePackFormat === 1) {
      const b = upgradeJava18EventToBedrock(k);
      modernKey = java19Events.get(k) ?? lookupBedrockToJavaEvent(b) ?? b;
    } else if (sourcePackFormat <= 3) {
      modernKey = upgradeJava112EventTo113(k);
    } else if (k.startsWith('entity.zombie_pigman.')) {
      modernKey = `entity.zombified_piglin.${k.slice('entity.zombie_pigman.'.length)}`;
    } else {
      modernKey = k;
    }

    let targetKey: string;
    if (targetPackFormat === 1) {
      if (java18Events.has(modernKey)) {
        targetKey = java18Events.get(modernKey)!;
      } else if (modernKey === 'ui.button.click') {
        targetKey = 'gui.button.press';
      } else {
        const b = lookupJavaToBedrockEvent(modernKey) || modernKey;
        targetKey = bedrockEventToJava18(b);
      }
    } else if (targetPackFormat <= 3) {
      targetKey = downgradeJava113EventTo112(modernKey);
    } else if (
      isPre116ModernJavaSounds(targetPackFormat, options?.targetVersionId) &&
      modernKey.startsWith('entity.zombified_piglin.')
    ) {
      targetKey = `entity.zombie_pigman.${modernKey.slice('entity.zombified_piglin.'.length)}`;
    } else {
      targetKey = modernKey;
    }
    return { modernKey, targetKey: targetPackFormat === 1 ? originalJava18Case(targetKey) : targetKey };
  };

  const remapEntry = (s: any) => {
    const name = typeof s === 'string' ? s : s?.name;
    if (typeof name !== 'string') return s;
    const local = name.replace(/^minecraft:/i, '');
    if (local.includes(':') || (options?.otherNamespace && local === name)) return s;
    const prefix = local !== name && (options?.otherNamespace || (s.type !== 'event' && targetPackFormat > 3))
      ? 'minecraft:' : '';
    const next = s.type === 'event' ? toModernAndTarget(local).targetKey : options?.file?.(local) ?? local;
    if (s.type === 'event' && !isValidJavaEventKey(next.toLowerCase())) return s;
    if (name === prefix + next) return s;
    return typeof s === 'string' ? prefix + next : { ...s, name: prefix + next };
  };
  if (options?.otherNamespace) {
    // Only explicit references to minecraft are ours to migrate. Preserve the
    // owner's IDs and original bytes when it doesn't use a changed reference.
    let changed = false;
    for (const entry of Object.values(parsed)) {
      if (!isPlainObject(entry) || !Array.isArray(entry.sounds)) continue;
      entry.sounds = entry.sounds.map((s: unknown) => {
        const next = remapEntry(s);
        if (next !== s) changed = true;
        return next;
      });
    }
    return changed ? JSON.stringify(parsed, null, 2) : jsonContent;
  }

  const out: Record<string, any> = Object.create(null);
  const primaryWritten = new Set<string>();

  const index = eventIndexOf(parsed, options);
  for (const [rawNorm, data] of index) {
    const { modernKey, targetKey } = toModernAndTarget(rawNorm);
    if (!isValidJavaEventKey(targetKey.toLowerCase())) continue;
    if ((sourcePackFormat === 1 && rawNorm === targetKey) || missingJavaTrigger(targetKey, targetPackFormat)) {
      options?.warn?.(CUSTOM_EVENT);
    }

    const nextData: Record<string, any> = { ...data };
    if (targetPackFormat === 1) {
      nextData.category = inferJava18Category(
        data.category,
        lookupJavaToBedrockEvent(modernKey) || targetKey,
        modernKey
      );
    } else {
      delete nextData.category;
    }

    if (Array.isArray(data.sounds)) {
      nextData.sounds = data.sounds
        .filter((s: unknown) => typeof s === 'string' || (isPlainObject(s) && typeof s.name === 'string'))
        .map(remapEntry);
    }

    let isPrimary: boolean;
    if (out[targetKey]) options?.warn?.(EVENT_COLLISION);
    const key = targetKey.toLowerCase();
    const known18 = targetPackFormat === 1 && (java18ToBedrock.has(key) || java19Events.has(key));
    if ((sourcePackFormat === 1 || known18) && index.has(key)) {
      isPrimary = rawNorm !== key;
    } else if (sourcePackFormat <= 3 && targetPackFormat > 3 && java112Events.has(targetKey)) {
      isPrimary = java113Events.get(rawNorm) === targetKey;
    } else if (targetPackFormat <= 3 && sourcePackFormat > 3 && java113Events.has(targetKey)) {
      isPrimary = java112Events.get(rawNorm) === targetKey;
    } else if (targetPackFormat === 1) {
      const bKey = targetKey.startsWith('records.')
        ? `record.${targetKey.slice('records.'.length)}`
        : targetKey === 'gui.button.press'
          ? 'random.click'
          : targetKey;
      isPrimary = java18Events.has(modernKey) || lookupBedrockToJavaEvent(bKey) === modernKey || modernKey === targetKey;
    } else {
      const upgraded18 = upgradeJava18EventToBedrock(rawNorm);
      isPrimary = (sourcePackFormat === 1 && rawNorm === 'gui.button.press') ||
        upgraded18 === rawNorm ||
        lookupBedrockToJavaEvent(upgraded18) === modernKey;
    }

    upsertEventEntry(
      out,
      primaryWritten,
      targetKey,
      isPrimary,
      Array.isArray(nextData.sounds) ? nextData.sounds : [],
      () => nextData
    );
  }

  return JSON.stringify(out, null, 2);
}
