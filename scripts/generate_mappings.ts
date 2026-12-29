import { createHash } from 'node:crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import minecraftData from 'minecraft-data';
import mcPackage from 'minecraft-data/package.json' with { type: 'json' };
import { writeMappingFiles } from './mapping-files.ts';
import { minRequiredCount, retentionGuardPasses } from './mapping-guard.ts';
import { FALLBACK_PAIR, LANGUAGE_SOURCES, PENDING_SOUND_TARGETS } from './mapping-sources.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUTHORITATIVE_SOUND_J2B_OVERRIDES: Record<string, string> = {
  'block.grass.break': 'dig.grass',
};

// Geyser's optional resource pack is not distributed with standalone Bedrock
// packs. Preserve the existing vanilla aliases when the upstream target is
// only available through that pack. Do not invent targets for new events.
const VANILLA_SOUND_ALIASES: Record<string, string> = {
  'block.bell.resonate': 'block.bell.hit',
  'entity.boat.paddle_water': 'random.swim',
  'entity.player.splash.high_speed': 'random.splash',
  'entity.skeleton_horse.ambient_water': 'mob.horse.skeleton.idle',
  'entity.skeleton_horse.gallop_water': 'mob.horse.gallop',
  'entity.skeleton_horse.jump_water': 'mob.horse.jump',
  'entity.skeleton_horse.step_water': 'mob.horse.soft',
  'entity.small_sulfur_cube.eat': 'random.eat',
  'entity.zombie.attack_iron_door': 'mob.zombie.wood',
  'item.armor.equip_turtle': 'armor.equip_generic',
  'item.crop.plant': 'hit.grass',
  'ui.toast.challenge_complete': 'random.toast',
};

const AUTHORITATIVE_SOUND_B2J_OVERRIDES: Record<string, string> = {
  'dig.grass': 'block.grass.break',
  'hit.grass': 'block.grass.hit',
  'random.click': 'ui.button.click',
  'random.orb': 'entity.experience_orb.pickup',
  'random.bow': 'entity.arrow.shoot',
  'random.bowhit': 'entity.arrow.hit',
  'random.explode': 'entity.generic.explode',
  'random.pop': 'entity.item.pickup',
  'random.swim': 'entity.player.swim',
  'random.splash': 'entity.player.splash',
  'random.fuse': 'entity.tnt.primed',
  'random.door_open': 'block.wooden_door.open',
  'random.door_close': 'block.wooden_door.close',
  'damage.fallbig': 'entity.player.big_fall',
  'damage.fallsmall': 'entity.player.small_fall',
  'mob.zombie.wood': 'entity.zombie.attack_wooden_door',
  'mob.blaze.breathe': 'entity.blaze.ambient',
};

function pickCanonicalJavaSoundEvent(bedrockEvent: string, candidates: string[]): string {
  if (candidates.includes(bedrockEvent)) return bedrockEvent;

  const bParts = bedrockEvent.split('.');
  const bFirst = bParts[0] || '';
  const bLast = bParts[bParts.length - 1] || '';

  let bSubject = '';
  if (bParts[0] === 'mob' && bParts[1] === 'horse' && bParts[2] === 'donkey') {
    bSubject = 'donkey';
  } else if (bParts[0] === 'mob' && bParts[1] === 'horse' && (bParts[2] === 'skeleton' || bParts[2] === 'zombie')) {
    bSubject = `${bParts[2]}_horse`;
  } else if (bParts[0] === 'step' && bParts[1] === 'web') {
    bSubject = 'cobweb';
  } else if (bParts.length >= 2) {
    bSubject = bParts[1];
  }

  let best = candidates[0];
  let bestScore = -Infinity;

  for (const j of candidates) {
    let score = 0;
    const jParts = j.split('.');
    const jFirst = jParts[0] || '';
    const jLast = jParts[jParts.length - 1] || '';

    if (j.startsWith('entity.parrot.imitate.')) score -= 100;
    if (j.startsWith('entity.villager.work_')) score -= 80;
    if (j.includes('illusioner') && !bedrockEvent.includes('illusioner')) score -= 25;
    if (j.includes('.baby_') && !bedrockEvent.includes('baby_')) score -= 20;
    if (j.includes('cat_royal') && !bedrockEvent.includes('royal')) score -= 15;
    if (j.includes('screaming') && !bedrockEvent.includes('screaming')) score -= 15;

    for (const mod of ['_far', '_land', '_water', '_small', '.underwater', '.complete', '.enchanted']) {
      if (j.includes(mod) && !bedrockEvent.includes(mod.replace(/^\./, ''))) score -= 10;
    }

    if ((bFirst === 'step' || bLast === 'step') && jLast === 'step') score += 50;
    else if ((bFirst === 'dig' || bFirst === 'break' || bLast === 'break') && jLast === 'break') score += 50;
    else if (bFirst === 'hit' && jLast === 'hit') score += 50;
    else if ((bFirst === 'place' || bLast === 'place') && jLast === 'place') score += 50;
    else if ((bFirst === 'fall' || bLast === 'fall') && jLast === 'fall') score += 50;
    else if ((bFirst.startsWith('open') || bLast === 'open') && jLast === 'open') score += 50;
    else if ((bFirst.startsWith('close') || bLast === 'close') && jLast === 'close') score += 50;
    else if ((bFirst === 'mob' || bFirst === 'game') && (bLast === 'hurt' || bLast === 'hit') && jLast === 'hurt') score += 50;
    else if ((bLast === 'death' || bLast === 'die') && jLast === 'death') score += 50;
    else if ((bLast === 'say' || bLast === 'idle' || bLast === 'ambient') && jLast === 'ambient') score += 50;
    else if (bLast === 'scream' && jLast === 'scream') score += 50;
    else if (bLast === 'yes' && jLast === 'yes') score += 50;
    else if (bLast === 'shear' && jLast === 'shear') score += 50;

    if (bSubject) {
      if (jParts.includes(bSubject)) {
        score += 40;
      } else {
        const bNorm = bSubject.replace(/_/g, '');
        if (jParts.some(p => p.replace(/_/g, '') === bNorm || p === `${bSubject}_block`)) {
          score += 20;
        }
      }
    }

    if (
      ['block', 'dig', 'step', 'hit', 'place', 'fall', 'break', 'open', 'close', 'open_door', 'close_door', 'open_trapdoor'].includes(bFirst) &&
      jFirst === 'block'
    ) {
      score += 10;
    } else if (['mob', 'game', 'entity'].includes(bFirst) && jFirst === 'entity') {
      score += 10;
    } else if (['item', 'bucket', 'bottle', 'armor', 'brush', 'bundle', 'crossbow', 'sign', 'horn'].includes(bFirst) && jFirst === 'item') {
      score += 10;
    }

    if (score > bestScore || (score === bestScore && (j.length < best.length || (j.length === best.length && j < best)))) {
      bestScore = score;
      best = j;
    }
  }

  return best;
}

export type SoundMappings = {
  java_to_bedrock: Record<string, string>;
  bedrock_to_java: Record<string, string>;
};

// These standalone mappings exist in the checked-in tables and both event
// catalogs (Java 26.4, Bedrock 1.26.70). Retain exact existing pairs after
// the upstream count check. New reverse mappings take precedence.
const REVIEWED_SOUND_ALIASES: SoundMappings = {
  java_to_bedrock: {
    'block.fungus.fall': 'dig.fungus',
    'block.fungus.hit': 'dig.fungus',
    'entity.salmon.ambient': 'mob.fish.step',
    'entity.tropical_fish.ambient': 'mob.fish.step',
    'music.nether.warped_forest': 'music.game.warped_forest',
    // Pinned Geyser replacements for these pairs would remove usable events on
    // older supported Bedrock clients. Both names still exist in v1.26.70.3.
    'block.bamboo_wood_hanging_sign.hit': 'step.bamboo_wood_hanging_sign',
    'block.cherry_wood_hanging_sign.hit': 'step.cherry_wood_hanging_sign',
    'block.coral_block.place': 'dig.coral',
    'block.fungus.step': 'dig.fungus',
    'block.hanging_sign.hit': 'step.hanging_sign',
    'block.nether_wood_hanging_sign.hit': 'step.nether_wood_hanging_sign',
    'block.note_block.imitate.wither_skeleton': 'note.witherskeleton',
    'block.polished_tuff.break': 'break.tuff',
    'block.polished_tuff.hit': 'hit.tuff',
    'block.shelf.hit': 'hit.chiseled_bookshelf',
    'block.slime_block.break': 'hit.slime',
    'block.slime_block.place': 'use.slime',
    'block.tuff.break': 'break.tuff',
    'block.tuff.hit': 'hit.tuff',
    'block.tuff_bricks.break': 'place.tuff_bricks',
    'block.tuff_bricks.hit': 'step.tuff_bricks',
    'block.wet_grass.place': 'use.grass',
    'block.wet_sponge.fall': 'fall.grass',
    'block.wool.place': 'use.cloth',
    'entity.baby_cat.purreow': 'mob.cat.purreow',
    'entity.cow.death': 'mob.cow.hurt',
    'entity.elder_guardian.flop': 'mob.guardian.flop',
    'entity.hostile.splash': 'random.splash',
    'entity.lingering_potion.throw': 'random.bow',
    'entity.parrot.imitate.drowned': 'mob.zombie.say',
    'entity.parrot.imitate.endermite': 'mob.endermite.say',
    'entity.parrot.imitate.guardian': 'mob.guardian.ambient',
    'entity.parrot.imitate.phantom': 'mob.phantom.idle',
    'entity.parrot.imitate.pillager': 'mob.pillager.idle',
    'entity.parrot.imitate.ravager': 'mob.ravager.ambient',
    'entity.parrot.imitate.warden': 'mob.warden.clicking',
    'entity.parrot.imitate.zoglin': 'mob.zoglin.idle',
    'entity.skeleton.shoot': 'random.bow',
    'entity.splash_potion.break': 'random.break',
    'entity.splash_potion.throw': 'random.bow',
    'entity.villager.work_armorer': 'block.blastfurnace.fire_crackle',
    'entity.villager.work_butcher': 'block.smoker.smoke',
    'entity.villager.work_cartographer': 'block.cartography_table.use',
    'entity.villager.work_cleric': 'random.potion.brewed',
    'entity.villager.work_farmer': 'block.composter.fill',
    'entity.villager.work_fisherman': 'block.barrel.open',
    'entity.villager.work_fletcher': 'dig.wood',
    'entity.villager.work_librarian': 'item.book.put',
    'entity.villager.work_shepherd': 'block.loom.use',
    'entity.villager.work_toolsmith': 'smithing_table.use',
    'entity.villager.work_weaponsmith': 'block.grindstone.use',
    'entity.wind_charge.throw': 'random.bow',
    'entity.zombie.destroy_egg': 'fall.egg',
    'item.armor.equip_nautilus': 'mob.horse.armor',
    'item.nautilus_saddle_equip': 'mob.horse.leather',
  },
  bedrock_to_java: {
    'block.cartography_table.use': 'entity.villager.work_cartographer',
    'block.loom.use': 'entity.villager.work_shepherd',
    'block.stonecutter.use': 'entity.villager.work_mason',
    'break.tuff': 'block.tuff.break',
    'fall.egg': 'entity.zombie.destroy_egg',
    'hit.tuff': 'block.tuff.hit',
    'mob.ghast.affectionate_scream': 'entity.ghast.warn',
    'mob.slime.squish': 'entity.slime.squish',
    'music.game.warped_forest': 'music.nether.warped_forest',
    'note.creeper': 'block.note_block.imitate.creeper',
    'note.enderdragon': 'block.note_block.imitate.ender_dragon',
    'note.piglin': 'block.note_block.imitate.piglin',
    'note.skeleton': 'block.note_block.imitate.skeleton',
    'note.witherskeleton': 'block.note_block.imitate.wither_skeleton',
    'note.zombie': 'block.note_block.imitate.zombie',
    'use.cloth': 'block.wool.place',
    'use.coral': 'block.coral_block.hit',
    'use.slime': 'block.slime_block.place',
  },
};

// Preserve the order of existing keys even if an unrelated section needs a real write.
function inSeedOrder(previous: Record<string, string> = {}, candidate: Record<string, string>) {
  const ordered = { ...previous, ...candidate };
  for (const key of Object.keys(previous)) {
    if (!Object.hasOwn(candidate, key)) delete ordered[key];
  }
  return ordered;
}

export function applySoundUpdate(content: {
  sounds_java_to_bedrock?: Record<string, string>;
  sounds_bedrock_to_java?: Record<string, string>;
}, generated: SoundMappings) {
  for (const direction of ['java_to_bedrock', 'bedrock_to_java'] as const) {
    const field = `sounds_${direction}` as const;
    const next = { ...generated[direction] };
    for (const [key, alias] of Object.entries(REVIEWED_SOUND_ALIASES[direction])) {
      if (content[field]?.[key] !== alias) continue;
      if (direction === 'java_to_bedrock' || !Object.hasOwn(next, key)) next[key] = alias;
    }
    content[field] = inSeedOrder(content[field], next);
  }
}

// Review both directions and pending transport choices before changing either pin.
const GEYSER_SOUNDS_SHA256 = '40caea9b5dfe121eebdd8758a78c95d7b0cf9b7df90d622f192579fac9e30432';
export const GEYSER_SOUNDS_COMMIT = '03224e6f18805cfccff3bea37770320cb62193d2';
export const GEYSER_SOUNDS_URL = `https://raw.githubusercontent.com/GeyserMC/mappings/${GEYSER_SOUNDS_COMMIT}/sounds.json`;
// Minimum retention for regenerated tables: 4/5 = 80%, as an exact fraction
// so the guard in mapping-guard.ts can be formally verified (float ratios do
// not translate faithfully to LemmaScript's integer model).
export const MIN_RETENTION_NUMERATOR = 4;
export const MIN_RETENTION_DENOMINATOR = 5;

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function buildSoundMappings(rawJ2b: Record<string, string>): SoundMappings {
  const j2b: Record<string, string> = { ...rawJ2b, ...AUTHORITATIVE_SOUND_J2B_OVERRIDES };
  for (const [key, value] of Object.entries(j2b)) {
    if (value.startsWith('geyseropt:')) {
      if (Object.hasOwn(VANILLA_SOUND_ALIASES, key)) j2b[key] = VANILLA_SOUND_ALIASES[key];
      else delete j2b[key];
    }
  }
  // Older packs and the fallback table use the arrow sound for bottles.
  // Bedrock 1.26.70+ selects its dedicated potion event at conversion time.
  if (j2b['entity.experience_bottle.throw'] === 'entity.egg.throw') {
    j2b['entity.experience_bottle.throw'] = 'random.bow';
  }
  const groups = new Map<string, string[]>();
  for (const [javaEvent, bedrockEvent] of Object.entries(j2b)) {
    let arr = groups.get(bedrockEvent);
    if (!arr) {
      arr = [];
      groups.set(bedrockEvent, arr);
    }
    arr.push(javaEvent);
  }

  const b2j: Record<string, string> = {};
  for (const [bedrockEvent, javaEvents] of groups.entries()) {
    b2j[bedrockEvent] = pickCanonicalJavaSoundEvent(bedrockEvent, javaEvents);
  }
  Object.assign(b2j, AUTHORITATIVE_SOUND_B2J_OVERRIDES);
  return { java_to_bedrock: j2b, bedrock_to_java: b2j };
}

// Resolve pending transport aliases before the many-to-one reverse choice.
// For example, attack.weak must not displace the existing attack.nodamage.
function standaloneSounds(generated: SoundMappings, previous: Record<string, string>) {
  const forward = { ...generated.java_to_bedrock };
  for (const [key, target] of Object.entries(PENDING_SOUND_TARGETS)) {
    if (forward[key] !== target) continue;
    if (Object.hasOwn(previous, key)) forward[key] = previous[key];
    else delete forward[key];
  }
  for (const [key, alias] of Object.entries(REVIEWED_SOUND_ALIASES.java_to_bedrock)) {
    if (previous[key] === alias) forward[key] = alias;
  }
  return buildSoundMappings(forward);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function parseGeyserSounds(raw: unknown): Record<string, string> {
  if (!isPlainRecord(raw)) {
    throw new Error('Invalid Geyser sounds payload: expected a JSON object');
  }

  const entries = Object.entries(raw);
  if (entries.length === 0) {
    throw new Error('Invalid Geyser sounds payload: object is empty');
  }

  const j2b: Record<string, string> = {};

  for (const [javaEvent, mapping] of entries) {
    const normalizedJava = javaEvent.trim().replace(/^minecraft:/, '');
    if (!normalizedJava || UNSAFE_KEYS.has(normalizedJava)) {
      throw new Error(`Invalid Geyser sound entry key: "${javaEvent}"`);
    }

    let bedrockEvent: string | undefined;
    if (typeof mapping === 'string') {
      bedrockEvent = mapping.trim();
    } else if (isPlainRecord(mapping) && typeof mapping.play_sound === 'string') {
      bedrockEvent = mapping.play_sound.trim();
    }

    if (!bedrockEvent || UNSAFE_KEYS.has(bedrockEvent)) {
      throw new Error(`Invalid Geyser sound mapping value for "${javaEvent}"`);
    }

    if (Object.hasOwn(j2b, normalizedJava) && j2b[normalizedJava] !== bedrockEvent) {
      throw new Error(
        `Conflicting duplicate Geyser sound mapping for "${normalizedJava}": "${j2b[normalizedJava]}" vs "${bedrockEvent}"`
      );
    }

    j2b[normalizedJava] = bedrockEvent;
  }

  return j2b;
}

function countValidEntries(table: unknown): number {
  if (!isPlainRecord(table)) return 0;
  return Object.entries(table).filter(([k, v]) => k.trim().length > 0 && typeof v === 'string' && v.trim().length > 0).length;
}

function assertValidRetentionFraction(numerator: number, denominator: number): void {
  if (
    !Number.isInteger(numerator) ||
    !Number.isInteger(denominator) ||
    numerator < 0 ||
    denominator <= 0 ||
    numerator > denominator
  ) {
    throw new Error(
      `Invalid retention fraction (${numerator}/${denominator}): expected integers with 0 <= numerator <= denominator and denominator > 0`
    );
  }
}

function validateBidirectionalMappings(
  kind: 'sound' | 'language',
  candidate: SoundMappings,
  existing: { java_to_bedrock?: unknown; bedrock_to_java?: unknown },
  label: string,
  minRetentionNumerator: number = MIN_RETENTION_NUMERATOR,
  minRetentionDenominator: number = MIN_RETENTION_DENOMINATOR
): void {
  assertValidRetentionFraction(minRetentionNumerator, minRetentionDenominator);

  const directions: Array<{ key: 'java_to_bedrock' | 'bedrock_to_java'; name: string }> = [
    { key: 'java_to_bedrock', name: 'java_to_bedrock' },
    { key: 'bedrock_to_java', name: 'bedrock_to_java' },
  ];

  for (const { key, name } of directions) {
    const table = candidate[key];
    if (!isPlainRecord(table)) {
      throw new Error(`Invalid ${name} ${kind} mappings for ${label}: expected an object`);
    }

    const entries = Object.entries(table);
    if (entries.length === 0) {
      throw new Error(`Invalid ${name} ${kind} mappings for ${label}: mapping table is empty`);
    }

    for (const [k, v] of entries) {
      if (!k.trim() || UNSAFE_KEYS.has(k) || typeof v !== 'string' || !v.trim() || UNSAFE_KEYS.has(v)) {
        throw new Error(`Invalid ${name} ${kind} mapping entry for ${label}: "${k}"`);
      }
    }

    const existingCount = countValidEntries(existing[key]);
    if (
      existingCount > 0 &&
      !retentionGuardPasses(entries.length, existingCount, minRetentionNumerator, minRetentionDenominator)
    ) {
      const minRequired = minRequiredCount(existingCount, minRetentionNumerator, minRetentionDenominator);
      throw new Error(
        `Refusing to overwrite ${label} (${kind} ${name}): count dropped abnormally from ${existingCount} to ${entries.length} (minimum required: ${minRequired})`
      );
    }
  }
}

export function validateSoundMappings(
  candidate: SoundMappings,
  existing: { java_to_bedrock?: unknown; bedrock_to_java?: unknown },
  label: string,
  minRetentionNumerator: number = MIN_RETENTION_NUMERATOR,
  minRetentionDenominator: number = MIN_RETENTION_DENOMINATOR
): void {
  validateBidirectionalMappings('sound', candidate, existing, label, minRetentionNumerator, minRetentionDenominator);
}

export function validateLanguageMappings(
  candidate: SoundMappings,
  existing: { java_to_bedrock?: unknown; bedrock_to_java?: unknown },
  label: string,
  minRetentionNumerator: number = MIN_RETENTION_NUMERATOR,
  minRetentionDenominator: number = MIN_RETENTION_DENOMINATOR
): void {
  validateBidirectionalMappings('language', candidate, existing, label, minRetentionNumerator, minRetentionDenominator);
}

function validateInputTable(table: unknown, name: string, label: string, required: boolean): void {
  if (!isPlainRecord(table) || (required && !Object.keys(table).length)) {
    throw new Error(`Missing or empty required ${name} in ${label}`);
  }
  for (const [k, v] of Object.entries(table)) {
    if (!k.trim() || UNSAFE_KEYS.has(k) || typeof v !== 'string' || !v.trim() || UNSAFE_KEYS.has(v)) {
      throw new Error(`Invalid ${name} mapping in ${label} for "${k}"`);
    }
  }
}

// Fetch authoritative sound mappings from pinned GeyserMC/mappings commit
export async function fetchGeyserSounds(
  url: string = GEYSER_SOUNDS_URL,
  fetchFn?: typeof fetch
): Promise<SoundMappings> {
  console.log(`Fetching authoritative sound mappings from ${url}...`);
  const res = await (fetchFn ?? fetch)(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`.trim());
  }
  let geyserSounds: unknown;
  if (!fetchFn && url === GEYSER_SOUNDS_URL) {
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (createHash('sha256').update(bytes).digest('hex') !== GEYSER_SOUNDS_SHA256) {
      throw new Error(`Unexpected Geyser sounds payload for ${GEYSER_SOUNDS_COMMIT}, refusing to update`);
    }
    geyserSounds = JSON.parse(new TextDecoder().decode(bytes));
  } else {
    geyserSounds = await res.json();
  }
  const rawJ2b = parseGeyserSounds(geyserSounds);
  const built = buildSoundMappings(rawJ2b);
  console.log(
    `  Loaded ${Object.keys(rawJ2b).length} Geyser sound events (j2b: ${Object.keys(built.java_to_bedrock).length}, b2j: ${Object.keys(built.bedrock_to_java).length})`
  );
  return built;
}

const langCache = new Map<string, { java_to_bedrock: Record<string, string>; bedrock_to_java: Record<string, string> }>();

function getLangCategory(k: string): string {
  if (k.startsWith('block.minecraft.') || k.startsWith('tile.')) return 'block';
  if (k.startsWith('item.minecraft.') || k.startsWith('item.')) return 'item';
  if (k.startsWith('entity.minecraft.') || k.startsWith('entity.')) return 'entity';
  if (k.startsWith('effect.minecraft.') || k.startsWith('potion.') || k.startsWith('effect.')) return 'effect';
  if (k.startsWith('enchantment.')) return 'enchantment';
  if (k.startsWith('biome.')) return 'biome';
  if (k.startsWith('death.')) return 'death';
  if (k.startsWith('gui.')) return 'gui';
  if (k.startsWith('menu.')) return 'menu';
  if (k.startsWith('options.')) return 'options';
  if (k.startsWith('commands.')) return 'commands';
  return 'other';
}

// Generate language keys only. Texture and item paths come from the existing tables and overrides.
export function getPrismarineLanguageMappings(
  javaVerId: string,
  bedrockVerId: string,
  loadMcData: (version: string) => any = minecraftData
) {
  const pair = `${javaVerId}_to_${bedrockVerId}`;
  if (!Object.hasOwn(LANGUAGE_SOURCES, pair)) {
    throw new Error(`Unregistered mapping pair ${pair}, review the language sources first`);
  }
  const [resolvedJava, resolvedBedrock] = LANGUAGE_SOURCES[pair];
  const supported = loadMcData === minecraftData ? minecraftData.supportedVersions : null;
  if (supported && (mcPackage.version !== '3.120.0' ||
      !supported.pc.includes(resolvedJava) || !supported.bedrock.includes(resolvedBedrock))) {
    throw new Error(`Expected minecraft-data 3.120.0 inputs for ${pair}: ${resolvedJava}, ${resolvedBedrock}`);
  }
  const cacheKey = `${resolvedJava}_${resolvedBedrock}`;
  const useCache = loadMcData === minecraftData;

  if (useCache) {
    const cached = langCache.get(cacheKey);
    if (cached) {
      return cached;
    }
  }

  const j2b: Record<string, string> = {};
  const b2j: Record<string, string> = {};

  const javaLang = loadMcData(resolvedJava)?.language;
  const bedLang = loadMcData(`bedrock_${resolvedBedrock}`)?.language;
  for (const table of [javaLang, bedLang]) {
    // Empty translations exist in vanilla. The keys and value types must still be valid.
    if (!isPlainRecord(table) || !Object.keys(table).length || Object.entries(table).some(
      ([key, value]) => !key.trim() || UNSAFE_KEYS.has(key) || typeof value !== 'string'
    )) {
      throw new Error(
        `Missing required PrismarineJS language data or invalid entries for Java ${javaVerId} <-> Bedrock ${bedrockVerId} (` +
        `sources ${resolvedJava} / ${resolvedBedrock})`
      );
    }
  }

  // Pass 1: Exact key match
  for (const jk of Object.keys(javaLang)) {
    if (Object.hasOwn(bedLang, jk)) {
      j2b[jk] = jk;
      b2j[jk] = jk;
    }
  }

  // Pass 2: Structural match for modern Java block/item/entity keys
  // Bedrock's stone_stairs and snow keys name cobblestone stairs and the full snow block.
  const blockNames = new Map([
    ['stone_stairs', 'normal_stone_stairs'], ['cobblestone_stairs', 'stone_stairs'],
    ['snow', 'snow_layer'], ['snow_block', 'snow'],
  ]);
  for (const jk of Object.keys(javaLang)) {
    if (j2b[jk]) continue;
    let cand: string | null = null;
    if (jk.startsWith('block.minecraft.')) {
      const block = jk.slice('block.minecraft.'.length);
      cand = `tile.${blockNames.get(block) ?? block}.name`;
    } else if (jk.startsWith('item.minecraft.')) {
      cand = `item.${jk.slice('item.minecraft.'.length)}.name`;
    } else if (jk.startsWith('entity.minecraft.')) {
      cand = `entity.${jk.slice('entity.minecraft.'.length)}.name`;
    }
    if (cand && Object.hasOwn(bedLang, cand)) {
      j2b[jk] = cand;
      if (!b2j[cand]) b2j[cand] = jk;
    }
  }

  // Pass 3: Category-aware English value match excluding noisy UI/EDU/store prefixes
  const bByVal = new Map<string, string[]>();
  for (const [bk, bv] of Object.entries(bedLang)) {
    if (!bv || typeof bv !== 'string') continue;
    const norm = bv.toLowerCase().trim();
    let arr = bByVal.get(norm);
    if (!arr) {
      arr = [];
      bByVal.set(norm, arr);
    }
    arr.push(bk);
  }

  const noisyRe = /^(joincode\.|store\.|howtoplay\.|itemGroup\.|contentlog\.|realmsSettingsScreen\.|xbox\.|feed\.|accessibility\.|narrator\.)/;
  for (const [jk, jv] of Object.entries(javaLang)) {
    if (j2b[jk] || !jv || typeof jv !== 'string') continue;
    const cands = bByVal.get(jv.toLowerCase().trim());
    if (!cands) continue;
    const jCat = getLangCategory(jk);
    let picked = cands.find((bk) => getLangCategory(bk) === jCat && !noisyRe.test(bk));
    if (!picked && (jCat === 'block' || jCat === 'item')) {
      const alt = jCat === 'block' ? 'item' : 'block';
      picked = cands.find((bk) => getLangCategory(bk) === alt && !noisyRe.test(bk));
    }
    if (!picked && jCat === 'other' && cands.length === 1 && !noisyRe.test(cands[0])) {
      picked = cands[0];
    }
    if (picked) {
      j2b[jk] = picked;
      if (!b2j[picked]) b2j[picked] = jk;
    }
  }

  if (Object.keys(j2b).length === 0 || Object.keys(b2j).length === 0) {
    throw new Error(
      `Generated empty PrismarineJS language mappings for Java ${resolvedJava} <-> Bedrock ${resolvedBedrock}`
    );
  }

  console.log(`  PrismarineJS matched ${Object.keys(j2b).length} language keys for Java ${resolvedJava} <-> Bedrock ${resolvedBedrock}`);

  const result = { java_to_bedrock: j2b, bedrock_to_java: b2j };
  if (useCache) {
    langCache.set(cacheKey, result);
  }
  return result;
}

// Authoritative texture overrides verified against Mojang/bedrock-samples
// (terrain_texture.json & item_texture.json)
const AUTHORITATIVE_TEXTURE_OVERRIDES: Record<string, string> = {
  // Terracotta & Stained Terracotta (was falsely mapped to glazed_terracotta_*)
  "assets/minecraft/textures/block/terracotta.png": "textures/blocks/hardened_clay.png",
  "assets/minecraft/textures/block/white_terracotta.png": "textures/blocks/hardened_clay_stained_white.png",
  "assets/minecraft/textures/block/orange_terracotta.png": "textures/blocks/hardened_clay_stained_orange.png",
  "assets/minecraft/textures/block/magenta_terracotta.png": "textures/blocks/hardened_clay_stained_magenta.png",
  "assets/minecraft/textures/block/light_blue_terracotta.png": "textures/blocks/hardened_clay_stained_light_blue.png",
  "assets/minecraft/textures/block/yellow_terracotta.png": "textures/blocks/hardened_clay_stained_yellow.png",
  "assets/minecraft/textures/block/lime_terracotta.png": "textures/blocks/hardened_clay_stained_lime.png",
  "assets/minecraft/textures/block/pink_terracotta.png": "textures/blocks/hardened_clay_stained_pink.png",
  "assets/minecraft/textures/block/gray_terracotta.png": "textures/blocks/hardened_clay_stained_gray.png",
  "assets/minecraft/textures/block/light_gray_terracotta.png": "textures/blocks/hardened_clay_stained_silver.png",
  "assets/minecraft/textures/block/cyan_terracotta.png": "textures/blocks/hardened_clay_stained_cyan.png",
  "assets/minecraft/textures/block/purple_terracotta.png": "textures/blocks/hardened_clay_stained_purple.png",
  "assets/minecraft/textures/block/blue_terracotta.png": "textures/blocks/hardened_clay_stained_blue.png",
  "assets/minecraft/textures/block/brown_terracotta.png": "textures/blocks/hardened_clay_stained_brown.png",
  "assets/minecraft/textures/block/green_terracotta.png": "textures/blocks/hardened_clay_stained_green.png",
  "assets/minecraft/textures/block/red_terracotta.png": "textures/blocks/hardened_clay_stained_red.png",
  "assets/minecraft/textures/block/black_terracotta.png": "textures/blocks/hardened_clay_stained_black.png",

  // Light Gray (Silver in Bedrock) blocks (was falsely mapped to gray / candle)
  "assets/minecraft/textures/block/light_gray_wool.png": "textures/blocks/wool_colored_silver.png",
  "assets/minecraft/textures/block/light_gray_concrete.png": "textures/blocks/concrete_silver.png",
  "assets/minecraft/textures/block/light_gray_concrete_powder.png": "textures/blocks/concrete_powder_silver.png",
  "assets/minecraft/textures/block/light_gray_glazed_terracotta.png": "textures/blocks/glazed_terracotta_silver.png",
  "assets/minecraft/textures/block/light_gray_stained_glass.png": "textures/blocks/glass_silver.png",
  "assets/minecraft/textures/block/light_gray_stained_glass_pane_top.png": "textures/blocks/glass_pane_top_silver.png",
  "assets/minecraft/textures/block/light_gray_shulker_box.png": "textures/blocks/shulker_top_silver.png",
  "assets/minecraft/textures/block/shulker_box.png": "textures/blocks/shulker_top_undyed.png",

  // Stone, Bricks, Sandstone, Prismarine
  "assets/minecraft/textures/block/bricks.png": "textures/blocks/brick.png",
  "assets/minecraft/textures/block/stone_bricks.png": "textures/blocks/stonebrick.png",
  "assets/minecraft/textures/block/mossy_stone_bricks.png": "textures/blocks/stonebrick_mossy.png",
  "assets/minecraft/textures/block/cracked_stone_bricks.png": "textures/blocks/stonebrick_cracked.png",
  "assets/minecraft/textures/block/chiseled_stone_bricks.png": "textures/blocks/stonebrick_carved.png",
  "assets/minecraft/textures/block/nether_bricks.png": "textures/blocks/nether_brick.png",
  "assets/minecraft/textures/block/polished_andesite.png": "textures/blocks/stone_andesite_smooth.png",
  "assets/minecraft/textures/block/polished_diorite.png": "textures/blocks/stone_diorite_smooth.png",
  "assets/minecraft/textures/block/polished_granite.png": "textures/blocks/stone_granite_smooth.png",
  "assets/minecraft/textures/block/smooth_stone.png": "textures/blocks/stone_slab_top.png",
  "assets/minecraft/textures/block/prismarine.png": "textures/blocks/prismarine_rough.png",
  "assets/minecraft/textures/block/sandstone.png": "textures/blocks/sandstone_normal.png",
  "assets/minecraft/textures/block/chiseled_sandstone.png": "textures/blocks/sandstone_carved.png",
  "assets/minecraft/textures/block/cut_sandstone.png": "textures/blocks/sandstone_smooth.png",
  "assets/minecraft/textures/block/red_sandstone.png": "textures/blocks/red_sandstone_normal.png",
  "assets/minecraft/textures/block/chiseled_red_sandstone.png": "textures/blocks/red_sandstone_carved.png",
  "assets/minecraft/textures/block/cut_red_sandstone.png": "textures/blocks/red_sandstone_smooth.png",
  "assets/minecraft/textures/block/quartz_pillar.png": "textures/blocks/quartz_block_lines.png",
  "assets/minecraft/textures/block/quartz_pillar_top.png": "textures/blocks/quartz_block_lines_top.png",

  // Woods, Logs, Planks, Doors
  "assets/minecraft/textures/block/dark_oak_log.png": "textures/blocks/log_big_oak.png",
  "assets/minecraft/textures/block/dark_oak_log_top.png": "textures/blocks/log_big_oak_top.png",
  "assets/minecraft/textures/block/dark_oak_planks.png": "textures/blocks/planks_big_oak.png",
  "assets/minecraft/textures/block/dark_oak_sapling.png": "textures/blocks/sapling_roofed_oak.png",
  "assets/minecraft/textures/block/oak_leaves.png": "textures/blocks/leaves_oak.png",
  "assets/minecraft/textures/block/spruce_leaves.png": "textures/blocks/leaves_spruce.png",
  "assets/minecraft/textures/block/birch_leaves.png": "textures/blocks/leaves_birch.png",
  "assets/minecraft/textures/block/jungle_leaves.png": "textures/blocks/leaves_jungle.png",
  "assets/minecraft/textures/block/acacia_leaves.png": "textures/blocks/leaves_acacia.png",
  "assets/minecraft/textures/block/dark_oak_leaves.png": "textures/blocks/leaves_big_oak.png",
  "assets/minecraft/textures/block/mangrove_leaves.png": "textures/blocks/mangrove_leaves.png",
  "assets/minecraft/textures/block/azalea_leaves.png": "textures/blocks/azalea_leaves.png",
  "assets/minecraft/textures/block/cherry_leaves.png": "textures/blocks/cherry_leaves.png",
  "assets/minecraft/textures/block/orange_poplar_leaves.png": "textures/blocks/orange_poplar_leaves.png",
  "assets/minecraft/textures/block/red_poplar_leaves.png": "textures/blocks/red_poplar_leaves.png",
  "assets/minecraft/textures/block/yellow_poplar_leaves.png": "textures/blocks/yellow_poplar_leaves.png",
  "assets/minecraft/textures/block/cherry_log.png": "textures/blocks/cherry_log_side.png",
  "assets/minecraft/textures/block/stripped_cherry_log.png": "textures/blocks/stripped_cherry_log_side.png",
  "assets/minecraft/textures/block/mangrove_log.png": "textures/blocks/mangrove_log_side.png",
  "assets/minecraft/textures/block/stripped_mangrove_log.png": "textures/blocks/stripped_mangrove_log_side.png",
  "assets/minecraft/textures/block/crimson_stem.png": "textures/blocks/huge_fungus/crimson_log_side.png",
  "assets/minecraft/textures/block/crimson_stem_top.png": "textures/blocks/huge_fungus/crimson_log_top.png",
  "assets/minecraft/textures/block/stripped_crimson_stem.png": "textures/blocks/huge_fungus/stripped_crimson_stem_side.png",
  "assets/minecraft/textures/block/stripped_crimson_stem_top.png": "textures/blocks/huge_fungus/stripped_crimson_stem_top.png",
  "assets/minecraft/textures/block/crimson_door_bottom.png": "textures/blocks/huge_fungus/crimson_door_lower.png",
  "assets/minecraft/textures/block/crimson_door_top.png": "textures/blocks/huge_fungus/crimson_door_top.png",
  "assets/minecraft/textures/block/warped_stem.png": "textures/blocks/huge_fungus/warped_stem_side.png",
  "assets/minecraft/textures/block/warped_stem_top.png": "textures/blocks/huge_fungus/warped_stem_top.png",
  "assets/minecraft/textures/block/stripped_warped_stem.png": "textures/blocks/huge_fungus/stripped_warped_stem_side.png",
  "assets/minecraft/textures/block/stripped_warped_stem_top.png": "textures/blocks/huge_fungus/stripped_warped_stem_top.png",
  "assets/minecraft/textures/block/warped_door_bottom.png": "textures/blocks/huge_fungus/warped_door_lower.png",
  "assets/minecraft/textures/block/warped_door_top.png": "textures/blocks/huge_fungus/warped_door_top.png",

  // Utility & Interactive Blocks (Furnace, Smoker, Blast Furnace, Redstone, etc.)
  "assets/minecraft/textures/block/furnace_front.png": "textures/blocks/furnace_front_off.png",
  "assets/minecraft/textures/block/blast_furnace_front.png": "textures/blocks/blast_furnace_front_off.png",
  "assets/minecraft/textures/block/smoker_front.png": "textures/blocks/smoker_front_off.png",
  "assets/minecraft/textures/block/dispenser_front.png": "textures/blocks/dispenser_front_horizontal.png",
  "assets/minecraft/textures/block/dropper_front.png": "textures/blocks/dropper_front_horizontal.png",
  "assets/minecraft/textures/block/observer_back_on.png": "textures/blocks/observer_back_lit.png",
  "assets/minecraft/textures/block/comparator.png": "textures/blocks/comparator_off.png",
  "assets/minecraft/textures/block/repeater.png": "textures/blocks/repeater_off.png",
  "assets/minecraft/textures/block/redstone_lamp.png": "textures/blocks/redstone_lamp_off.png",
  "assets/minecraft/textures/block/activator_rail_on.png": "textures/blocks/rail_activator_powered.png",
  "assets/minecraft/textures/block/detector_rail_on.png": "textures/blocks/rail_detector_powered.png",
  "assets/minecraft/textures/block/powered_rail.png": "textures/blocks/rail_golden.png",
  "assets/minecraft/textures/block/powered_rail_on.png": "textures/blocks/rail_golden_powered.png",
  "assets/minecraft/textures/block/rail.png": "textures/blocks/rail_normal.png",
  "assets/minecraft/textures/block/rail_corner.png": "textures/blocks/rail_normal_turned.png",
  "assets/minecraft/textures/block/note_block.png": "textures/blocks/noteblock.png",
  "assets/minecraft/textures/block/grindstone_side.png": "textures/blocks/grindstone_side.png",
  "assets/minecraft/textures/block/grindstone_pivot.png": "textures/blocks/grindstone_pivot.png",
  "assets/minecraft/textures/block/grindstone_round.png": "textures/blocks/grindstone_round.png",
  "assets/minecraft/textures/block/fletching_table_front.png": "textures/blocks/fletcher_table_side1.png",
  "assets/minecraft/textures/block/fletching_table_side.png": "textures/blocks/fletcher_table_side2.png",
  "assets/minecraft/textures/block/stonecutter_saw.png": "textures/blocks/stonecutter2_saw.png",
  "assets/minecraft/textures/block/stonecutter_side.png": "textures/blocks/stonecutter2_side.png",
  "assets/minecraft/textures/block/stonecutter_top.png": "textures/blocks/stonecutter2_top.png",
  "assets/minecraft/textures/block/stonecutter_bottom.png": "textures/blocks/stonecutter2_bottom.png",
  "assets/minecraft/textures/block/chipped_anvil_top.png": "textures/blocks/anvil_top_damaged_1.png",
  "assets/minecraft/textures/block/damaged_anvil_top.png": "textures/blocks/anvil_top_damaged_2.png",
  "assets/minecraft/textures/block/end_portal_frame_top.png": "textures/blocks/endframe_top.png",
  "assets/minecraft/textures/block/end_portal_frame_side.png": "textures/blocks/endframe_side.png",
  "assets/minecraft/textures/block/end_portal_frame_eye.png": "textures/blocks/endframe_eye.png",
  "assets/minecraft/textures/block/item_frame.png": "textures/blocks/itemframe_background.png",
  "assets/minecraft/textures/block/lightning_rod_on.png": "textures/blocks/lightning_rod_powered.png",
  "assets/minecraft/textures/block/carved_pumpkin.png": "textures/blocks/pumpkin_face_off.png",
  "assets/minecraft/textures/block/jack_o_lantern.png": "textures/blocks/pumpkin_face_on.png",

  // Dirt, Grass, Plants, Crops
  "assets/minecraft/textures/block/grass_block_side.png": "textures/blocks/grass_side.png",
  "assets/minecraft/textures/block/grass_block_snow.png": "textures/blocks/grass_side_snowed.png",
  "assets/minecraft/textures/block/rooted_dirt.png": "textures/blocks/dirt_with_roots.png",
  "assets/minecraft/textures/block/farmland_moist.png": "textures/blocks/farmland_wet.png",
  "assets/minecraft/textures/block/melon_stem.png": "textures/blocks/melon_stem_disconnected.png",
  "assets/minecraft/textures/block/pumpkin_stem.png": "textures/blocks/pumpkin_stem_disconnected.png",
  "assets/minecraft/textures/block/wheat_stage0.png": "textures/blocks/wheat_stage_0.png",
  "assets/minecraft/textures/block/wheat_stage1.png": "textures/blocks/wheat_stage_1.png",
  "assets/minecraft/textures/block/wheat_stage2.png": "textures/blocks/wheat_stage_2.png",
  "assets/minecraft/textures/block/wheat_stage3.png": "textures/blocks/wheat_stage_3.png",
  "assets/minecraft/textures/block/wheat_stage4.png": "textures/blocks/wheat_stage_4.png",
  "assets/minecraft/textures/block/wheat_stage5.png": "textures/blocks/wheat_stage_5.png",
  "assets/minecraft/textures/block/wheat_stage6.png": "textures/blocks/wheat_stage_6.png",
  "assets/minecraft/textures/block/wheat_stage7.png": "textures/blocks/wheat_stage_7.png",
  "assets/minecraft/textures/block/carrots_stage0.png": "textures/blocks/carrots_stage_0.png",
  "assets/minecraft/textures/block/carrots_stage1.png": "textures/blocks/carrots_stage_1.png",
  "assets/minecraft/textures/block/carrots_stage2.png": "textures/blocks/carrots_stage_2.png",
  "assets/minecraft/textures/block/carrots_stage3.png": "textures/blocks/carrots_stage_3.png",
  "assets/minecraft/textures/block/potatoes_stage0.png": "textures/blocks/potatoes_stage_0.png",
  "assets/minecraft/textures/block/potatoes_stage1.png": "textures/blocks/potatoes_stage_1.png",
  "assets/minecraft/textures/block/potatoes_stage2.png": "textures/blocks/potatoes_stage_2.png",
  "assets/minecraft/textures/block/potatoes_stage3.png": "textures/blocks/potatoes_stage_3.png",
  "assets/minecraft/textures/block/beetroots_stage0.png": "textures/blocks/beetroots_stage_0.png",
  "assets/minecraft/textures/block/beetroots_stage1.png": "textures/blocks/beetroots_stage_1.png",
  "assets/minecraft/textures/block/beetroots_stage2.png": "textures/blocks/beetroots_stage_2.png",
  "assets/minecraft/textures/block/beetroots_stage3.png": "textures/blocks/beetroots_stage_3.png",
  "assets/minecraft/textures/block/nether_wart_stage0.png": "textures/blocks/nether_wart_stage_0.png",
  "assets/minecraft/textures/block/nether_wart_stage1.png": "textures/blocks/nether_wart_stage_1.png",
  "assets/minecraft/textures/block/nether_wart_stage2.png": "textures/blocks/nether_wart_stage_2.png",
  "assets/minecraft/textures/block/cocoa_stage0.png": "textures/blocks/cocoa_stage_0.png",
  "assets/minecraft/textures/block/cocoa_stage1.png": "textures/blocks/cocoa_stage_1.png",
  "assets/minecraft/textures/block/cocoa_stage2.png": "textures/blocks/cocoa_stage_2.png",
  "assets/minecraft/textures/block/torchflower_crop_stage1.png": "textures/blocks/torchflower_crop_stage_1.png",
  "assets/minecraft/textures/block/flowering_azalea_leaves.png": "textures/blocks/azalea_leaves_flowers.png",
  "assets/minecraft/textures/block/lilac_bottom.png": "textures/blocks/double_plant_syringa_bottom.png",
  "assets/minecraft/textures/block/lilac_top.png": "textures/blocks/double_plant_syringa_top.png",
  "assets/minecraft/textures/block/peony_bottom.png": "textures/blocks/double_plant_paeonia_bottom.png",
  "assets/minecraft/textures/block/peony_top.png": "textures/blocks/double_plant_paeonia_top.png",
  "assets/minecraft/textures/block/rose_bush_bottom.png": "textures/blocks/double_plant_rose_bottom.png",
  "assets/minecraft/textures/block/rose_bush_top.png": "textures/blocks/double_plant_rose_top.png",
  "assets/minecraft/textures/block/sunflower_bottom.png": "textures/blocks/double_plant_sunflower_bottom.png",
  "assets/minecraft/textures/block/sunflower_top.png": "textures/blocks/double_plant_sunflower_top.png",
  "assets/minecraft/textures/block/tall_grass_bottom.png": "textures/blocks/double_plant_grass_bottom.png",
  "assets/minecraft/textures/block/tall_grass_top.png": "textures/blocks/double_plant_grass_top.png",
  "assets/minecraft/textures/block/large_fern_bottom.png": "textures/blocks/double_plant_fern_bottom.png",
  "assets/minecraft/textures/block/large_fern_top.png": "textures/blocks/double_plant_fern_top.png",
  "assets/minecraft/textures/block/poppy.png": "textures/blocks/flower_rose.png",
  "assets/minecraft/textures/block/azure_bluet.png": "textures/blocks/flower_houstonia.png",
  "assets/minecraft/textures/block/cobweb.png": "textures/blocks/web.png",
  "assets/minecraft/textures/block/sugar_cane.png": "textures/blocks/reeds.png",
  "assets/minecraft/textures/block/lily_pad.png": "textures/blocks/waterlily.png",
  "assets/minecraft/textures/block/dead_bush.png": "textures/blocks/deadbush.png",
  "assets/minecraft/textures/block/short_grass.png": "textures/blocks/tallgrass.png",
  "assets/minecraft/textures/block/grass.png": "textures/blocks/tallgrass.png",
  "assets/minecraft/textures/block/fern.png": "textures/blocks/fern.png",
  "assets/minecraft/textures/block/cactus_top.png": "textures/blocks/cactus_top.png",
  "assets/minecraft/textures/block/cactus_side.png": "textures/blocks/cactus_side.png",
  "assets/minecraft/textures/block/cactus_bottom.png": "textures/blocks/cactus_bottom.png",
  "assets/minecraft/textures/block/tube_coral_block.png": "textures/blocks/coral_blue.png",
  "assets/minecraft/textures/block/brain_coral_block.png": "textures/blocks/coral_pink.png",
  "assets/minecraft/textures/block/bubble_coral_block.png": "textures/blocks/coral_purple.png",
  "assets/minecraft/textures/block/fire_coral_block.png": "textures/blocks/coral_red.png",
  "assets/minecraft/textures/block/horn_coral_block.png": "textures/blocks/coral_yellow.png",
  "assets/minecraft/textures/block/dead_tube_coral_block.png": "textures/blocks/coral_blue_dead.png",
  "assets/minecraft/textures/block/dead_brain_coral_block.png": "textures/blocks/coral_pink_dead.png",
  "assets/minecraft/textures/block/dead_bubble_coral_block.png": "textures/blocks/coral_purple_dead.png",
  "assets/minecraft/textures/block/dead_fire_coral_block.png": "textures/blocks/coral_red_dead.png",
  "assets/minecraft/textures/block/dead_horn_coral_block.png": "textures/blocks/coral_yellow_dead.png",
  "assets/minecraft/textures/block/tube_coral.png": "textures/blocks/coral_plant_blue.png",
  "assets/minecraft/textures/block/brain_coral.png": "textures/blocks/coral_plant_pink.png",
  "assets/minecraft/textures/block/bubble_coral.png": "textures/blocks/coral_plant_purple.png",
  "assets/minecraft/textures/block/fire_coral.png": "textures/blocks/coral_plant_red.png",
  "assets/minecraft/textures/block/horn_coral.png": "textures/blocks/coral_plant_yellow.png",
  "assets/minecraft/textures/block/dead_tube_coral.png": "textures/blocks/coral_plant_blue_dead.png",
  "assets/minecraft/textures/block/dead_brain_coral.png": "textures/blocks/coral_plant_pink_dead.png",
  "assets/minecraft/textures/block/dead_bubble_coral.png": "textures/blocks/coral_plant_purple_dead.png",
  "assets/minecraft/textures/block/dead_fire_coral.png": "textures/blocks/coral_plant_red_dead.png",
  "assets/minecraft/textures/block/dead_horn_coral.png": "textures/blocks/coral_plant_yellow_dead.png",
  "assets/minecraft/textures/block/tube_coral_fan.png": "textures/blocks/coral_fan_blue.png",
  "assets/minecraft/textures/block/brain_coral_fan.png": "textures/blocks/coral_fan_pink.png",
  "assets/minecraft/textures/block/bubble_coral_fan.png": "textures/blocks/coral_fan_purple.png",
  "assets/minecraft/textures/block/fire_coral_fan.png": "textures/blocks/coral_fan_red.png",
  "assets/minecraft/textures/block/horn_coral_fan.png": "textures/blocks/coral_fan_yellow.png",
  "assets/minecraft/textures/block/dead_tube_coral_fan.png": "textures/blocks/coral_fan_blue_dead.png",
  "assets/minecraft/textures/block/dead_brain_coral_fan.png": "textures/blocks/coral_fan_pink_dead.png",
  "assets/minecraft/textures/block/dead_bubble_coral_fan.png": "textures/blocks/coral_fan_purple_dead.png",
  "assets/minecraft/textures/block/dead_fire_coral_fan.png": "textures/blocks/coral_fan_red_dead.png",
  "assets/minecraft/textures/block/dead_horn_coral_fan.png": "textures/blocks/coral_fan_yellow_dead.png",
  "assets/minecraft/textures/block/jigsaw_top.png": "textures/blocks/jigsaw_front.png",
  "assets/minecraft/textures/block/jigsaw_bottom.png": "textures/blocks/jigsaw_back.png",
  "assets/minecraft/textures/block/cave_vines.png": "textures/blocks/cave_vines_head.png",
  "assets/minecraft/textures/block/cave_vines_lit.png": "textures/blocks/cave_vines_head_berries.png",
  "assets/minecraft/textures/block/cave_vines_plant.png": "textures/blocks/cave_vines_body.png",
  "assets/minecraft/textures/block/cave_vines_plant_lit.png": "textures/blocks/cave_vines_body_berries.png",
  "assets/minecraft/textures/block/twisting_vines.png": "textures/blocks/twisting_vines_bottom.png",
  "assets/minecraft/textures/block/twisting_vines_plant.png": "textures/blocks/twisting_vines_base.png",
  "assets/minecraft/textures/block/weeping_vines.png": "textures/blocks/weeping_vines_bottom.png",
  "assets/minecraft/textures/block/weeping_vines_plant.png": "textures/blocks/weeping_vines_base.png",

  // Destroy stages
  "assets/minecraft/textures/block/destroy_stage_0.png": "textures/environment/destroy_stage_0.png",
  "assets/minecraft/textures/block/destroy_stage_1.png": "textures/environment/destroy_stage_1.png",
  "assets/minecraft/textures/block/destroy_stage_2.png": "textures/environment/destroy_stage_2.png",
  "assets/minecraft/textures/block/destroy_stage_3.png": "textures/environment/destroy_stage_3.png",
  "assets/minecraft/textures/block/destroy_stage_4.png": "textures/environment/destroy_stage_4.png",
  "assets/minecraft/textures/block/destroy_stage_5.png": "textures/environment/destroy_stage_5.png",
  "assets/minecraft/textures/block/destroy_stage_6.png": "textures/environment/destroy_stage_6.png",
  "assets/minecraft/textures/block/destroy_stage_7.png": "textures/environment/destroy_stage_7.png",
  "assets/minecraft/textures/block/destroy_stage_8.png": "textures/environment/destroy_stage_8.png",
  "assets/minecraft/textures/block/destroy_stage_9.png": "textures/environment/destroy_stage_9.png",

  // Items
  "assets/minecraft/textures/item/bow.png": "textures/items/bow_standby.png",
  "assets/minecraft/textures/item/bucket.png": "textures/items/bucket_empty.png",
  "assets/minecraft/textures/item/cod_bucket.png": "textures/items/bucket_cod.png",
  "assets/minecraft/textures/item/cooked_cod.png": "textures/items/fish_cooked.png",
  "assets/minecraft/textures/item/cod.png": "textures/items/fish_raw.png",
  "assets/minecraft/textures/item/salmon.png": "textures/items/fish_salmon_raw.png",
  "assets/minecraft/textures/item/cooked_salmon.png": "textures/items/fish_salmon_cooked.png",
  "assets/minecraft/textures/item/tropical_fish.png": "textures/items/fish_clownfish_raw.png",
  "assets/minecraft/textures/item/pufferfish.png": "textures/items/fish_pufferfish_raw.png",
  "assets/minecraft/textures/item/fishing_rod.png": "textures/items/fishing_rod_uncast.png",
  "assets/minecraft/textures/item/fishing_rod_cast.png": "textures/items/fishing_rod_cast.png",
  "assets/minecraft/textures/item/fire_charge.png": "textures/items/fireball.png",
  "assets/minecraft/textures/item/firework_rocket.png": "textures/items/fireworks.png",
  "assets/minecraft/textures/item/firework_star.png": "textures/items/fireworks_charge.png",
  "assets/minecraft/textures/item/minecart.png": "textures/items/minecart_normal.png",
  "assets/minecraft/textures/item/tnt_minecart.png": "textures/items/minecart_tnt.png",
  "assets/minecraft/textures/item/nether_brick.png": "textures/items/netherbrick.png",
  "assets/minecraft/textures/item/sugar_cane.png": "textures/items/reeds.png",
  "assets/minecraft/textures/item/slime_ball.png": "textures/items/slimeball.png",
  "assets/minecraft/textures/item/glistering_melon_slice.png": "textures/items/melon_speckled.png",
  "assets/minecraft/textures/item/potion.png": "textures/items/potion_bottle_drinkable.png",
  "assets/minecraft/textures/item/glass_bottle.png": "textures/items/potion_bottle_empty.png",
  "assets/minecraft/textures/item/leather_helmet.png": "textures/items/leather_helmet.png",
  "assets/minecraft/textures/item/leather_chestplate.png": "textures/items/leather_chestplate.png",
  "assets/minecraft/textures/item/leather_leggings.png": "textures/items/leather_leggings.png",
  "assets/minecraft/textures/item/leather_boots.png": "textures/items/leather_boots.png",
  "assets/minecraft/textures/item/leather_horse_armor.png": "textures/items/leather_horse_armor.png",
  "assets/minecraft/textures/item/dark_oak_sign.png": "textures/items/sign_darkoak.png",
  "assets/minecraft/textures/item/oak_sign.png": "textures/items/sign.png",
  "assets/minecraft/textures/item/dark_oak_boat.png": "textures/items/boat_darkoak.png",
  "assets/minecraft/textures/item/music_disc_5.png": "textures/items/record_5.png",
  "assets/minecraft/textures/item/music_disc_otherside.png": "textures/items/record_otherside.png",
  "assets/minecraft/textures/item/music_disc_pigstep.png": "textures/items/record_pigstep.png",
  "assets/minecraft/textures/item/turtle_scute.png": "textures/items/turtle_shell_piece.png",
  "assets/minecraft/textures/item/ink_sac.png": "textures/items/dye_powder_black_new.png",
  "assets/minecraft/textures/item/cocoa_beans.png": "textures/items/dye_powder_brown_new.png",
  "assets/minecraft/textures/item/lapis_lazuli.png": "textures/items/dye_powder_blue_new.png",
  "assets/minecraft/textures/item/bone_meal.png": "textures/items/dye_powder_white_new.png",
  "assets/minecraft/textures/item/glow_ink_sac.png": "textures/items/dye_powder_glow.png",
  "assets/minecraft/textures/item/rabbit.png": "textures/items/rabbit_raw.png",
  "assets/minecraft/textures/item/cooked_porkchop.png": "textures/items/hoglin_meat_cooked.png",
  "assets/minecraft/textures/item/porkchop.png": "textures/items/hoglin_meat_raw.png",
  "assets/minecraft/textures/item/heart_of_the_sea.png": "textures/items/heartofthesea_closed.png",
  "assets/minecraft/textures/item/bell.png": "textures/items/villagebell.png",

  // 1.21.4+ Pale Garden & Resin & Creaking & Eyeblossom
  "assets/minecraft/textures/block/pale_oak_log.png": "textures/blocks/pale_oak_log_side.png",
  "assets/minecraft/textures/block/pale_oak_log_top.png": "textures/blocks/pale_oak_log_top.png",
  "assets/minecraft/textures/block/stripped_pale_oak_log.png": "textures/blocks/stripped_pale_oak_log_side.png",
  "assets/minecraft/textures/block/stripped_pale_oak_log_top.png": "textures/blocks/stripped_pale_oak_log_top.png",
  "assets/minecraft/textures/block/pale_oak_planks.png": "textures/blocks/pale_oak_planks.png",
  "assets/minecraft/textures/block/pale_oak_leaves.png": "textures/blocks/pale_oak_leaves.png",
  "assets/minecraft/textures/block/pale_oak_sapling.png": "textures/blocks/pale_oak_sapling.png",
  "assets/minecraft/textures/block/pale_oak_door_bottom.png": "textures/blocks/pale_oak_door_bottom.png",
  "assets/minecraft/textures/block/pale_oak_door_top.png": "textures/blocks/pale_oak_door_top.png",
  "assets/minecraft/textures/block/pale_oak_trapdoor.png": "textures/blocks/pale_oak_trapdoor.png",
  "assets/minecraft/textures/block/pale_moss_block.png": "textures/blocks/pale_moss_block.png",
  "assets/minecraft/textures/block/pale_moss_carpet.png": "textures/blocks/pale_moss.png",
  "assets/minecraft/textures/block/pale_moss_carpet_side_small.png": "textures/blocks/pale_moss_carpet_side_tip.png",
  "assets/minecraft/textures/block/pale_moss_carpet_side_tall.png": "textures/blocks/pale_moss_carpet_side_base.png",
  "assets/minecraft/textures/block/pale_hanging_moss.png": "textures/blocks/pale_hanging_moss_middle.png",
  "assets/minecraft/textures/block/pale_hanging_moss_tip.png": "textures/blocks/pale_hanging_moss_tip.png",
  "assets/minecraft/textures/block/open_eyeblossom.png": "textures/blocks/eyeblossom_blooming.png",
  "assets/minecraft/textures/block/closed_eyeblossom.png": "textures/blocks/eyeblossom_dormant.png",
  "assets/minecraft/textures/block/open_eyeblossom_emissive.png": "textures/blocks/eyeblossom_eyes_blooming.png",
  "assets/minecraft/textures/block/creaking_heart_awake.png": "textures/blocks/creaking_heart_side_active.png",
  "assets/minecraft/textures/block/creaking_heart_dormant.png": "textures/blocks/creaking_heart_side_dormant.png",
  "assets/minecraft/textures/block/creaking_heart.png": "textures/blocks/creaking_heart_side_inactive.png",
  "assets/minecraft/textures/block/creaking_heart_top_awake.png": "textures/blocks/creaking_heart_top_active.png",
  "assets/minecraft/textures/block/creaking_heart_top_dormant.png": "textures/blocks/creaking_heart_top_dormant.png",
  "assets/minecraft/textures/block/creaking_heart_top.png": "textures/blocks/creaking_heart_top_inactive.png",
  "assets/minecraft/textures/block/resin_block.png": "textures/blocks/resin_block.png",
  "assets/minecraft/textures/block/resin_bricks.png": "textures/blocks/resin_bricks.png",
  "assets/minecraft/textures/block/chiseled_resin_bricks.png": "textures/blocks/chiseled_resin_bricks.png",
  "assets/minecraft/textures/block/resin_clump.png": "textures/blocks/resin_clump.png",
  "assets/minecraft/textures/item/resin_brick.png": "textures/items/resin_brick.png",
  "assets/minecraft/textures/item/resin_clump.png": "textures/items/resin_clump.png",
  "assets/minecraft/textures/item/pale_oak_boat.png": "textures/items/pale_oak_boat.png",
  "assets/minecraft/textures/item/pale_oak_chest_boat.png": "textures/items/pale_oak_chest_boat.png",
  "assets/minecraft/textures/item/pale_oak_door.png": "textures/items/pale_oak_door.png",
  "assets/minecraft/textures/item/pale_oak_sign.png": "textures/items/pale_oak_sign.png",
  "assets/minecraft/textures/item/pale_oak_hanging_sign.png": "textures/items/pale_oak_hanging_sign.png",

  // 1.21.5+ Spring Drop (Bush, Firefly Bush, Wildflowers, Leaf Litter, Cactus Flower, Dry Grass)
  "assets/minecraft/textures/block/bush.png": "textures/blocks/bush.png",
  "assets/minecraft/textures/block/firefly_bush.png": "textures/blocks/firefly_bush.png",
  "assets/minecraft/textures/block/firefly_bush_emissive.png": "textures/blocks/firefly_bush_firefly.png",
  "assets/minecraft/textures/block/cactus_flower.png": "textures/blocks/cactus_flower.png",
  "assets/minecraft/textures/block/leaf_litter.png": "textures/blocks/leaf_litter.png",
  "assets/minecraft/textures/block/short_dry_grass.png": "textures/blocks/short_dry_grass.png",
  "assets/minecraft/textures/block/tall_dry_grass.png": "textures/blocks/tall_dry_grass.png",
  "assets/minecraft/textures/block/wildflowers.png": "textures/blocks/wildflowers.png",
  "assets/minecraft/textures/block/wildflowers_stem.png": "textures/blocks/wildflowers_stem.png",

  // Decorated Pot & Conduit
  "assets/minecraft/textures/entity/decorated_pot/decorated_pot_base.png": "textures/blocks/decorated_pot_base.png",
  "assets/minecraft/textures/entity/decorated_pot/decorated_pot_side.png": "textures/blocks/decorated_pot_side.png",
  "assets/minecraft/textures/entity/conduit/base.png": "textures/blocks/conduit_base.png",
  "assets/minecraft/textures/entity/conduit/cage.png": "textures/blocks/conduit_cage.png",
  "assets/minecraft/textures/entity/conduit/closed_eye.png": "textures/blocks/conduit_closed.png",
  "assets/minecraft/textures/entity/conduit/open_eye.png": "textures/blocks/conduit_open.png",
  "assets/minecraft/textures/entity/conduit/wind.png": "textures/blocks/conduit_wind_horizontal.png",
  "assets/minecraft/textures/entity/conduit/wind_vertical.png": "textures/blocks/conduit_wind_vertical.png",

  // Entities & Armor & Environment
  "assets/minecraft/textures/entity/creeper/creeper.png": "textures/entity/creeper/creeper.png",
  "assets/minecraft/textures/entity/creeper/creeper_armor.png": "textures/entity/creeper/creeper_armor.png",
  "assets/minecraft/textures/entity/creaking/creaking.png": "textures/entity/creaking/creaking.png",
  "assets/minecraft/textures/entity/creaking/creaking_eyes.png": "textures/entity/creaking/creaking_eyes.png",
  "assets/minecraft/textures/entity/end_crystal/end_crystal.png": "textures/entity/endercrystal/endercrystal.png",
  "assets/minecraft/textures/entity/end_crystal/end_crystal_beam.png": "textures/entity/endercrystal/endercrystal_beam.png",
  "assets/minecraft/textures/entity/turtle/big_sea_turtle.png": "textures/entity/sea_turtle.png",
  "assets/minecraft/textures/entity/snow_golem.png": "textures/entity/snow_golem.png",
  "assets/minecraft/textures/entity/wandering_trader.png": "textures/entity/wandering_trader.png",
  "assets/minecraft/textures/entity/piglin/zombified_piglin.png": "textures/entity/pig/pigzombie.png",
  "assets/minecraft/textures/entity/iron_golem/iron_golem.png": "textures/entity/iron_golem.png",
  "assets/minecraft/textures/entity/iron_golem/iron_golem_crackiness_high.png": "textures/entity/iron_golem/cracked_high.png",
  "assets/minecraft/textures/entity/iron_golem/iron_golem_crackiness_medium.png": "textures/entity/iron_golem/cracked_medium.png",
  "assets/minecraft/textures/entity/iron_golem/iron_golem_crackiness_low.png": "textures/entity/iron_golem/cracked_low.png",
  "assets/minecraft/textures/entity/cat/all_black.png": "textures/entity/cat/allblackcat.png",
  "assets/minecraft/textures/entity/cat/black.png": "textures/entity/cat/tuxedo.png",
  "assets/minecraft/textures/entity/cat/british_shorthair.png": "textures/entity/cat/britishshorthair.png",
  "assets/minecraft/textures/entity/cat/calico.png": "textures/entity/cat/calico.png",
  "assets/minecraft/textures/entity/cat/jellie.png": "textures/entity/cat/jellie.png",
  "assets/minecraft/textures/entity/cat/persian.png": "textures/entity/cat/persian.png",
  "assets/minecraft/textures/entity/cat/ragdoll.png": "textures/entity/cat/ragdoll.png",
  "assets/minecraft/textures/entity/cat/red.png": "textures/entity/cat/redtabby.png",
  "assets/minecraft/textures/entity/cat/siamese.png": "textures/entity/cat/siamesecat.png",
  "assets/minecraft/textures/entity/cat/tabby.png": "textures/entity/cat/tabby.png",
  "assets/minecraft/textures/entity/cat/white.png": "textures/entity/cat/white.png",
  "assets/minecraft/textures/entity/cat/cat_collar.png": "textures/entity/cat/white_tame.png",
  "assets/minecraft/textures/entity/wolf/wolf_collar.png": "textures/entity/wolf/wolf_tame.png",
  "assets/minecraft/textures/entity/wolf/wolf_armor.png": "textures/entity/wolf/wolf_armor.png",
  "assets/minecraft/textures/entity/wolf/wolf_armor_overlay.png": "textures/entity/wolf/wolf_armor_dyed.png",
  "assets/minecraft/textures/entity/wolf/wolf_armor_crackiness_high.png": "textures/entity/wolf/wolf_armor_cracked_high.png",
  "assets/minecraft/textures/entity/wolf/wolf_armor_crackiness_medium.png": "textures/entity/wolf/wolf_armor_cracked_medium.png",
  "assets/minecraft/textures/entity/wolf/wolf_armor_crackiness_low.png": "textures/entity/wolf/wolf_armor_cracked_low.png",
  "assets/minecraft/textures/entity/signs/oak.png": "textures/entity/sign.png",
  "assets/minecraft/textures/entity/signs/spruce.png": "textures/entity/sign_spruce.png",
  "assets/minecraft/textures/entity/signs/birch.png": "textures/entity/sign_birch.png",
  "assets/minecraft/textures/entity/signs/jungle.png": "textures/entity/sign_jungle.png",
  "assets/minecraft/textures/entity/signs/acacia.png": "textures/entity/sign_acacia.png",
  "assets/minecraft/textures/entity/signs/dark_oak.png": "textures/entity/sign_darkoak.png",
  "assets/minecraft/textures/entity/signs/crimson.png": "textures/entity/sign_crimson.png",
  "assets/minecraft/textures/entity/signs/warped.png": "textures/entity/sign_warped.png",
  "assets/minecraft/textures/entity/signs/mangrove.png": "textures/entity/mangrove_sign.png",
  "assets/minecraft/textures/entity/signs/cherry.png": "textures/entity/cherry_sign.png",
  "assets/minecraft/textures/entity/signs/bamboo.png": "textures/entity/bamboo_sign.png",
  "assets/minecraft/textures/entity/signs/pale_oak.png": "textures/entity/pale_oak_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/oak.png": "textures/entity/oak_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/spruce.png": "textures/entity/spruce_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/birch.png": "textures/entity/birch_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/jungle.png": "textures/entity/jungle_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/acacia.png": "textures/entity/acacia_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/dark_oak.png": "textures/entity/dark_oak_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/crimson.png": "textures/entity/crimson_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/warped.png": "textures/entity/warped_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/mangrove.png": "textures/entity/mangrove_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/cherry.png": "textures/entity/cherry_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/bamboo.png": "textures/entity/bamboo_hanging_sign.png",
  "assets/minecraft/textures/entity/signs/hanging/pale_oak.png": "textures/entity/pale_oak_hanging_sign.png",
  "assets/minecraft/textures/entity/boat/oak.png": "textures/entity/boat/boat_oak.png",
  "assets/minecraft/textures/entity/boat/spruce.png": "textures/entity/boat/boat_spruce.png",
  "assets/minecraft/textures/entity/boat/birch.png": "textures/entity/boat/boat_birch.png",
  "assets/minecraft/textures/entity/boat/jungle.png": "textures/entity/boat/boat_jungle.png",
  "assets/minecraft/textures/entity/boat/acacia.png": "textures/entity/boat/boat_acacia.png",
  "assets/minecraft/textures/entity/boat/dark_oak.png": "textures/entity/boat/boat_darkoak.png",
  "assets/minecraft/textures/entity/boat/mangrove.png": "textures/entity/boat/mangrove_boat.png",
  "assets/minecraft/textures/entity/boat/cherry.png": "textures/entity/boat/cherry_boat.png",
  "assets/minecraft/textures/entity/boat/bamboo.png": "textures/entity/boat/bamboo_raft.png",
  "assets/minecraft/textures/entity/boat/pale_oak.png": "textures/entity/boat/pale_oak_boat.png",
  "assets/minecraft/textures/entity/chest_boat/oak.png": "textures/entity/boat/chest_boat_oak.png",
  "assets/minecraft/textures/entity/chest_boat/spruce.png": "textures/entity/boat/chest_boat_spruce.png",
  "assets/minecraft/textures/entity/chest_boat/birch.png": "textures/entity/boat/chest_boat_birch.png",
  "assets/minecraft/textures/entity/chest_boat/jungle.png": "textures/entity/boat/chest_boat_jungle.png",
  "assets/minecraft/textures/entity/chest_boat/acacia.png": "textures/entity/boat/chest_boat_acacia.png",
  "assets/minecraft/textures/entity/chest_boat/dark_oak.png": "textures/entity/boat/chest_boat_darkoak.png",
  "assets/minecraft/textures/entity/chest_boat/mangrove.png": "textures/entity/boat/chest_boat_mangrove.png",
  "assets/minecraft/textures/entity/chest_boat/cherry.png": "textures/entity/boat/chest_boat_cherry.png",
  "assets/minecraft/textures/entity/chest_boat/bamboo.png": "textures/entity/boat/chest_boat_bamboo.png",
  "assets/minecraft/textures/entity/chest_boat/pale_oak.png": "textures/entity/boat/chest_boat_pale_oak.png",
  "assets/minecraft/textures/entity/bed/light_gray.png": "textures/entity/bed/silver.png",
  "assets/minecraft/textures/entity/shulker/shulker_light_gray.png": "textures/entity/shulker/shulker_silver.png",
  "assets/minecraft/textures/entity/shulker/shulker.png": "textures/entity/shulker/shulker_undyed.png",
  "assets/minecraft/textures/entity/llama/decor/light_gray.png": "textures/entity/llama/decor/decor_silver.png",
  "assets/minecraft/textures/entity/llama/decor/trader_llama.png": "textures/entity/llama/decor/trader_llama_decor.png",
  "assets/minecraft/textures/models/armor/chainmail_layer_1.png": "textures/models/armor/chain_1.png",
  "assets/minecraft/textures/models/armor/chainmail_layer_2.png": "textures/models/armor/chain_2.png",
  "assets/minecraft/textures/models/armor/diamond_layer_1.png": "textures/models/armor/diamond_1.png",
  "assets/minecraft/textures/models/armor/diamond_layer_2.png": "textures/models/armor/diamond_2.png",
  "assets/minecraft/textures/models/armor/gold_layer_1.png": "textures/models/armor/gold_1.png",
  "assets/minecraft/textures/models/armor/gold_layer_2.png": "textures/models/armor/gold_2.png",
  "assets/minecraft/textures/models/armor/iron_layer_1.png": "textures/models/armor/iron_1.png",
  "assets/minecraft/textures/models/armor/iron_layer_2.png": "textures/models/armor/iron_2.png",
  "assets/minecraft/textures/models/armor/leather_layer_1.png": "textures/models/armor/leather_1.png",
  "assets/minecraft/textures/models/armor/leather_layer_2.png": "textures/models/armor/leather_2.png",
  "assets/minecraft/textures/models/armor/netherite_layer_1.png": "textures/models/armor/netherite_1.png",
  "assets/minecraft/textures/models/armor/netherite_layer_2.png": "textures/models/armor/netherite_2.png",
  "assets/minecraft/textures/models/armor/turtle_layer_1.png": "textures/models/armor/turtle_1.png",
  "assets/minecraft/textures/entity/elytra.png": "textures/models/armor/elytra.png",
  "assets/minecraft/textures/colormap/foliage.png": "textures/colormap/foliage.png",
  "assets/minecraft/textures/colormap/grass.png": "textures/colormap/grass.png",
  "assets/minecraft/textures/colormap/dry_foliage.png": "textures/colormap/dry_foliage.png",
  "assets/minecraft/textures/environment/end_sky.png": "textures/environment/end_sky.png",
  "assets/minecraft/textures/environment/moon_phases.png": "textures/environment/moon_phases.png",
  "assets/minecraft/textures/environment/sun.png": "textures/environment/sun.png",
  "assets/minecraft/textures/environment/rain.png": "textures/environment/weather.png",
  "assets/minecraft/textures/misc/pumpkinblur.png": "textures/misc/pumpkinblur.png",

  // 26.3+ Poplar Wood
  "assets/minecraft/textures/block/poplar_log.png": "textures/blocks/poplar_log_side.png",
  "assets/minecraft/textures/block/poplar_log_top.png": "textures/blocks/poplar_log_top.png",
  "assets/minecraft/textures/block/stripped_poplar_log.png": "textures/blocks/stripped_poplar_log_side.png",
  "assets/minecraft/textures/block/stripped_poplar_log_top.png": "textures/blocks/stripped_poplar_log_top.png",

  // Collision & Entity fixes
  "assets/minecraft/textures/entity/bed/brown.png": "textures/entity/bed/brown.png",
  "assets/minecraft/textures/entity/bed/red.png": "textures/entity/bed/red.png",
  "assets/minecraft/textures/entity/bed/white.png": "textures/entity/bed/white.png",
  "assets/minecraft/textures/entity/skeleton/skeleton.png": "textures/entity/skeleton/skeleton.png",
  "assets/minecraft/textures/entity/skeleton/wither_skeleton.png": "textures/entity/skeleton/wither_skeleton.png",
  "assets/minecraft/textures/entity/piglin/piglin.png": "textures/entity/piglin/piglin.png",
  "assets/minecraft/textures/entity/shield/creeper.png": "textures/entity/shield_patterns/creeper.png",
  "assets/minecraft/textures/block/bamboo_stage0.png": "textures/blocks/bamboo_sapling.png",
  "assets/minecraft/textures/block/redstone_dust_dot.png": "textures/blocks/redstone_dust_cross.png",
  "assets/minecraft/textures/block/tall_seagrass_top.png": "textures/blocks/seagrass_doubletall_top_a.png",
  "assets/minecraft/textures/block/tall_seagrass_bottom.png": "textures/blocks/seagrass_doubletall_bottom_a.png",
  "assets/minecraft/textures/block/water_still.png": "textures/blocks/water_still_grey.png",
  "assets/minecraft/textures/block/water_flow.png": "textures/blocks/water_flow_grey.png",
  "assets/minecraft/textures/block/lava_still.png": "textures/blocks/lava_still.png",
  "assets/minecraft/textures/block/lava_flow.png": "textures/blocks/lava_flow.png",
};

// Many-to-one Bedrock -> Java aliases (preserved across `pnpm run update-mappings` without clobbering java_to_bedrock)
const AUTHORITATIVE_B2J_ONLY_OVERRIDES: Record<string, string> = {
  "textures/blocks/tallgrass.png": "assets/minecraft/textures/block/grass.png",
  "textures/entity/creeper/creeper_charged.png": "assets/minecraft/textures/entity/creeper/creeper_armor.png",
  "textures/blocks/leaves_oak_opaque.png": "assets/minecraft/textures/block/oak_leaves.png",
  "textures/blocks/leaves_spruce_opaque.png": "assets/minecraft/textures/block/spruce_leaves.png",
  "textures/blocks/leaves_birch_opaque.png": "assets/minecraft/textures/block/birch_leaves.png",
  "textures/blocks/leaves_jungle_opaque.png": "assets/minecraft/textures/block/jungle_leaves.png",
  "textures/blocks/leaves_acacia_opaque.png": "assets/minecraft/textures/block/acacia_leaves.png",
  "textures/blocks/leaves_big_oak_opaque.png": "assets/minecraft/textures/block/dark_oak_leaves.png",
  "textures/blocks/mangrove_leaves_opaque.png": "assets/minecraft/textures/block/mangrove_leaves.png",
  "textures/blocks/azalea_leaves_opaque.png": "assets/minecraft/textures/block/azalea_leaves.png",
  "textures/blocks/azalea_leaves_flowers_opaque.png": "assets/minecraft/textures/block/flowering_azalea_leaves.png",
  "textures/blocks/cherry_leaves_opaque.png": "assets/minecraft/textures/block/cherry_leaves.png",
  "textures/blocks/pale_oak_leaves_opaque.png": "assets/minecraft/textures/block/pale_oak_leaves.png",
  "textures/blocks/grass_side_carried.png": "assets/minecraft/textures/block/grass_block_side.png",
  "textures/blocks/grass_block_snow.png": "assets/minecraft/textures/block/grass_block_snow.png",
  "textures/blocks/grass_carried.png": "assets/minecraft/textures/block/grass_block_top.png",
  "textures/blocks/seagrass_doubletall_bottom_a.png": "assets/minecraft/textures/block/tall_seagrass_bottom.png",
  "textures/blocks/seagrass_doubletall_bottom_b.png": "assets/minecraft/textures/block/tall_seagrass_bottom.png",
  "textures/blocks/seagrass_doubletall_top_a.png": "assets/minecraft/textures/block/tall_seagrass_top.png",
  "textures/blocks/seagrass_doubletall_top_b.png": "assets/minecraft/textures/block/tall_seagrass_top.png",
  "textures/blocks/kelp_a.png": "assets/minecraft/textures/block/kelp_plant.png",
  "textures/blocks/kelp_b.png": "assets/minecraft/textures/block/kelp_plant.png",
  "textures/blocks/kelp_c.png": "assets/minecraft/textures/block/kelp_plant.png",
  "textures/blocks/kelp_d.png": "assets/minecraft/textures/block/kelp_plant.png",
  "textures/blocks/kelp_top.png": "assets/minecraft/textures/block/kelp.png",
  "textures/blocks/kelp_top_bulb.png": "assets/minecraft/textures/block/kelp.png",
  "textures/blocks/bamboo_leaf.png": "assets/minecraft/textures/block/bamboo_large_leaves.png",
  "textures/blocks/bamboo_sapling.png": "assets/minecraft/textures/block/bamboo_stage0.png",
  "textures/blocks/trip_wire.png": "assets/minecraft/textures/block/tripwire.png",
  "textures/blocks/trip_wire_source.png": "assets/minecraft/textures/block/tripwire_hook.png",
  "textures/blocks/redstone_dust_cross.png": "assets/minecraft/textures/block/redstone_dust_dot.png",
  "textures/blocks/warped_door_lower.png": "assets/minecraft/textures/block/warped_door_bottom.png",
  "textures/blocks/warped_door_top.png": "assets/minecraft/textures/block/warped_door_top.png",
  "textures/blocks/crimson_door_lower.png": "assets/minecraft/textures/block/crimson_door_bottom.png",
  "textures/blocks/crimson_door_top.png": "assets/minecraft/textures/block/crimson_door_top.png",
  "textures/entity/piglin/zombie_piglin.png": "assets/minecraft/textures/entity/piglin/zombified_piglin.png",
  "textures/entity/bat_v2.png": "assets/minecraft/textures/entity/bat.png",
  "textures/entity/cat/siamese.png": "assets/minecraft/textures/entity/cat/siamese.png",
  "textures/entity/cat/blackcat.png": "assets/minecraft/textures/entity/cat/all_black.png",
  "textures/entity/zombie_villager2/zombie-villager.png": "assets/minecraft/textures/entity/zombie_villager/zombie_villager.png",
  "textures/items/boat_dark_oak.png": "assets/minecraft/textures/item/dark_oak_boat.png",
  "textures/items/boat.png": "assets/minecraft/textures/item/oak_boat.png",
  "textures/blocks/orange_poplar_leaves_opaque.png": "assets/minecraft/textures/block/orange_poplar_leaves.png",
  "textures/blocks/red_poplar_leaves_opaque.png": "assets/minecraft/textures/block/red_poplar_leaves.png",
  "textures/blocks/yellow_poplar_leaves_opaque.png": "assets/minecraft/textures/block/yellow_poplar_leaves.png",
  "textures/blocks/hanging_pale_moss_middle.png": "assets/minecraft/textures/block/pale_hanging_moss.png",
  "textures/blocks/hanging_pale_moss_tip.png": "assets/minecraft/textures/block/pale_hanging_moss_tip.png",
};

function applyTextureOverrides(content: any, isFallback = false) {
  const reverseOnly = Object.entries(content.bedrock_to_java as Record<string, string>)
    .filter(([bedrock, java]) => content.java_to_bedrock[java] !== bedrock);

  delete content.java_to_bedrock['assets/minecraft/textures/block/grass_block_side_overlay.png'];
  delete content.java_to_bedrock['assets/minecraft/textures/blocks/grass_side_overlay.png'];
  delete content.java_to_bedrock['assets/textures/block/grass_block_side_overlay.png'];
  delete content.java_to_bedrock['assets/textures/blocks/grass_side_overlay.png'];
  delete content.java_to_bedrock['assets/minecraft/textures/block/conduit.png'];
  delete content.java_to_bedrock['assets/textures/block/conduit.png'];
  delete content.java_to_bedrock['assets/minecraft/textures/block/Flowering_azalea_leaves.png'];
  delete content.java_to_bedrock['assets/textures/block/Flowering_azalea_leaves.png'];

  const pollutedKeyPatterns = [
    /\/item\/empty_slot_/,
    /\/item\/(clock|compass|recovery_compass)_\d+\.png$/,
    /\/item\/(leather_.*_overlay|wolf_armor_overlay|filled_map_markings|spyglass_model|bundle_filled|spectral_arrow|pitcher_plant)\.png$/,
    /\/blocks?\/(bamboo_fence_particle|bamboo_fence_gate_particle|big_dripleaf_tip|dried_kelp_bottom|redstone_dust_line1|redstone_dust_overlay)\.png$/,
    /\/entity\/banner\//,
    /\/entity\/(villager|zombie_villager)\/(profession|profession_level|type)\//,
    /\/entity\/equipment\/(llama_body|horse_body|humanoid|humanoid_baby|humanoid_leggings|nautilus_body)\//,
  ];
  for (const key of Object.keys(content.java_to_bedrock)) {
    if (pollutedKeyPatterns.some(rx => rx.test(key))) {
      delete content.java_to_bedrock[key];
      continue;
    }
    const target = content.java_to_bedrock[key];
    if (key.endsWith('.ogg') && typeof target === 'string' && target.endsWith('.fsb')) {
      content.java_to_bedrock[key] = target.replace(/\.fsb$/, '.ogg');
    } else if (!isFallback && typeof target === 'string') {
      if (/^assets\/minecraft\/textures\/blocks\/leaves_(oak|spruce|birch|jungle|acacia|big_oak)\.png$/.test(key)) {
        content.java_to_bedrock[key] = target.replace(/_opaque\.png$/, '.png');
      } else if (key === 'assets/minecraft/textures/blocks/grass_side.png') {
        content.java_to_bedrock[key] = 'textures/blocks/grass_side.png';
      }
    }
  }

  for (const [javaFull, bedrockPath] of Object.entries(AUTHORITATIVE_TEXTURE_OVERRIDES)) {
    const javaKey = isFallback ? javaFull.replace(/^assets\/minecraft\//, 'assets/') : javaFull;
    content.java_to_bedrock[javaKey] = bedrockPath;
  }

  // Keep a still-valid reverse choice. Resolve new ties lexically so JSON
  // insertion order never decides the winner. Explicit overrides win last.
  const rebuiltB2J: Record<string, string> = {};
  for (const [javaKey, bedrockPath] of Object.entries(content.java_to_bedrock) as [string, string][]) {
    if (!Object.hasOwn(rebuiltB2J, bedrockPath) || javaKey < rebuiltB2J[bedrockPath]) {
      rebuiltB2J[bedrockPath] = javaKey;
    }
  }
  for (const [bedrockPath, javaKey] of Object.entries(content.bedrock_to_java) as [string, string][]) {
    if (content.java_to_bedrock[javaKey] === bedrockPath) rebuiltB2J[bedrockPath] = javaKey;
  }
  const explicitTargets = new Set<string>();
  for (const [javaFull, bedrockPath] of Object.entries(AUTHORITATIVE_TEXTURE_OVERRIDES)) {
    if (explicitTargets.has(bedrockPath) && !Object.hasOwn(AUTHORITATIVE_B2J_ONLY_OVERRIDES, bedrockPath)) {
      throw new Error(`Choose a reverse mapping for ${bedrockPath} in AUTHORITATIVE_B2J_ONLY_OVERRIDES`);
    }
    explicitTargets.add(bedrockPath);
    const javaKey = isFallback ? javaFull.replace(/^assets\/minecraft\//, 'assets/') : javaFull;
    rebuiltB2J[bedrockPath] = javaKey;
  }
  for (const [bedrockPath, javaFull] of Object.entries(AUTHORITATIVE_B2J_ONLY_OVERRIDES)) {
    const javaKey = isFallback ? javaFull.replace(/^assets\/minecraft\//, 'assets/') : javaFull;
    rebuiltB2J[bedrockPath] = javaKey;
  }
  // A second forward alias may still point to the same Bedrock key.
  for (const [key, java] of reverseOnly) {
    if (rebuiltB2J[key] !== java && !explicitTargets.has(key) && !Object.hasOwn(AUTHORITATIVE_B2J_ONLY_OVERRIDES, key)) {
      throw new Error(`Review reverse-only texture "${key}" before removal or add it to AUTHORITATIVE_B2J_ONLY_OVERRIDES`);
    }
  }
  content.bedrock_to_java = inSeedOrder(content.bedrock_to_java, rebuiltB2J);
}

export type UpdateMappingsOptions = {
  mappingsDir?: string;
  baseMappingPath?: string;
  texturesOnly?: boolean;
  langOnly?: boolean;
  soundsOnly?: boolean;
  fetchFn?: typeof fetch;
  getLangMappingsFn?: (javaVerId: string, bedrockVerId: string) => SoundMappings;
  minRetentionNumerator?: number;
  minRetentionDenominator?: number;
};

export async function updateMappings(options: UpdateMappingsOptions = {}) {
  const texturesOnly = options.texturesOnly ?? process.argv.includes('--textures-only');
  const langOnly = options.langOnly ?? process.argv.includes('--lang-only');
  const soundsOnly = options.soundsOnly ?? process.argv.includes('--sounds-only');
  const mappingsDir = options.mappingsDir ?? path.join(__dirname, '../src/lib/pack/mappings');
  const baseMappingPath = options.baseMappingPath ?? path.join(__dirname, '../src/lib/pack/mappings.json');
  const getLangMappingsFn = options.getLangMappingsFn ?? getPrismarineLanguageMappings;
  const {
    minRetentionNumerator = MIN_RETENTION_NUMERATOR,
    minRetentionDenominator = MIN_RETENTION_DENOMINATOR,
  } = options;

  if (Object.hasOwn(options, 'minRetentionRatio')) {
    throw new Error(
      'Legacy option "minRetentionRatio" is no longer supported; pass integer "minRetentionNumerator" and "minRetentionDenominator" instead'
    );
  }
  assertValidRetentionFraction(minRetentionNumerator, minRetentionDenominator);

  if ([texturesOnly, langOnly, soundsOnly].filter(Boolean).length > 1) {
    throw new Error('Select only one of --textures-only, --lang-only and --sounds-only');
  }
  if ((options.mappingsDir === undefined) !== (options.baseMappingPath === undefined)) {
    throw new Error('Supply both mappingsDir and baseMappingPath to isolate a custom update');
  }

  // An explicit directory can contain a subset. The CLI must always cover the whole registry.
  const files = (await fs.readdir(mappingsDir)).filter(file => file.endsWith('.json')).sort();
  if (!files.length) throw new Error('No versioned mapping tables found');
  const targets = files.map(label => {
    const pair = label.slice(0, -5);
    if (!Object.hasOwn(LANGUAGE_SOURCES, pair)) {
      throw new Error(`Invalid mapping filename "${label}": unregistered Java/Bedrock pair`);
    }
    return { label, filePath: path.join(mappingsDir, label), pair, fallback: false };
  });
  if (!options.mappingsDir) {
    for (const pair of Object.keys(LANGUAGE_SOURCES)) {
      if (!files.includes(`${pair}.json`)) throw new Error(`Missing mapping table ${pair}.json`);
    }
  }
  if (targets.some(t => path.resolve(t.filePath) === path.resolve(baseMappingPath))) {
    throw new Error('Fallback path overlaps a versioned mapping');
  }
  targets.push({ label: path.basename(baseMappingPath), filePath: baseMappingPath, pair: FALLBACK_PAIR, fallback: true });

  const geyserSounds = !texturesOnly && !langOnly && !soundsOnly
    ? await fetchGeyserSounds(GEYSER_SOUNDS_URL, options.fetchFn)
    : null;
  const stagedWrites = [];
  const retention = [minRetentionNumerator, minRetentionDenominator] as const;

  for (const { label, filePath, pair, fallback } of targets) {
    const original = await fs.readFile(filePath, 'utf8');
    const seed = JSON.parse(original);
    const content = { ...seed };
    for (const direction of ['java_to_bedrock', 'bedrock_to_java']) {
      if (!langOnly && !soundsOnly) {
        validateInputTable(content?.[direction], 'texture ' + direction, label, !options.mappingsDir);
      }
      if (soundsOnly || geyserSounds) {
        const name = 'sounds_' + direction;
        validateInputTable(content?.[name], name, label, true);
      }
      if (!texturesOnly && !soundsOnly) {
        const name = 'lang_' + direction;
        validateInputTable(content?.[name], name, label, !options.mappingsDir);
      }
    }
    if (!langOnly && !soundsOnly) applyTextureOverrides(content, fallback);
    if (soundsOnly || geyserSounds) {
      const existing = {
        java_to_bedrock: content.sounds_java_to_bedrock,
        bedrock_to_java: content.sounds_bedrock_to_java,
      };
      // Do not let local aliases conceal a partial upstream catalog.
      if (geyserSounds) validateSoundMappings(geyserSounds, existing, label, ...retention);
      const candidate = geyserSounds
        ? standaloneSounds(geyserSounds, existing.java_to_bedrock)
        : buildSoundMappings(existing.java_to_bedrock);
      applySoundUpdate(content, candidate);
      validateSoundMappings({
        java_to_bedrock: content.sounds_java_to_bedrock,
        bedrock_to_java: content.sounds_bedrock_to_java,
      }, existing, label, ...retention);
    }
    if (!texturesOnly && !soundsOnly) {
      const [java, bedrock] = pair.split('_to_');
      const lang = getLangMappingsFn(java, bedrock);
      validateLanguageMappings(lang, {
        java_to_bedrock: content.lang_java_to_bedrock,
        bedrock_to_java: content.lang_bedrock_to_java,
      }, label, ...retention);
      content.lang_java_to_bedrock = inSeedOrder(content.lang_java_to_bedrock, lang.java_to_bedrock);
      content.lang_bedrock_to_java = inSeedOrder(content.lang_bedrock_to_java, lang.bedrock_to_java);

      // Counts alone can hide removal of a manual key. The offline --sounds-only
      // mode deliberately rebuilds the reverse table from local forward keys.
      const refreshed = ['lang_java_to_bedrock', 'lang_bedrock_to_java'];
      if (geyserSounds) refreshed.push('sounds_java_to_bedrock', 'sounds_bedrock_to_java');
      for (const field of refreshed) {
        for (const key of Object.keys(seed[field])) {
          if (!Object.hasOwn(content[field], key)) {
            throw new Error(`Review removal of ${field} key "${key}" in ${label} before regenerating`);
          }
        }
      }
    }
    stagedWrites.push({ filePath, original, content });
  }

  const updated = await writeMappingFiles(stagedWrites);
  console.log(`Validated ${targets.length} mapping files, replaced ${updated}`);
}

const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const unknown = process.argv.slice(2).find(arg => !['--lang-only', '--sounds-only', '--textures-only'].includes(arg));
  if (unknown) throw new Error(`Unknown update-mappings option: ${unknown}`);
  updateMappings().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
