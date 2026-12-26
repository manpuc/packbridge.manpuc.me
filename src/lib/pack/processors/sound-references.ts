import { strFromU8, strToU8 } from 'fflate';
import { parseJsonc } from '../metadata';
import { BEDROCK_VERSIONS, type BedrockVersion, type JavaVersion } from '../versions';
import { compareBedrockVersion } from './gui';
import {
  bedrockToJavaSounds, flatBedrockSounds, isPre116ModernJavaSounds,
  javaToBedrockSounds, migrateJavaSounds, missingBedrockTrigger,
} from './sounds';

type SoundVersion = { id?: string } & (Pick<JavaVersion, 'packFormat'> | Pick<BedrockVersion, 'minEngineVersion'>);
interface SoundChange {
  target?: string;
  bytes?: Uint8Array;
  warning?: string;
  skip?: string;
  extraDefinition?: { path: string; bytes: Uint8Array };
}

const JAVA = 'assets/minecraft/sounds';
const DEFINITIONS = 'sounds/sound_definitions.json';
const NO_ROLE = 'Sound preserved without a verified default trigger in this version';
const ALIAS = 'Sound path alias collision; kept both files and reassigned their references';
const SHARED_CLICK = 'Bedrock random.click is shared with block actions; separate button behavior is not guaranteed';
const SHARED_FILES = /^(?:ambient\/weather\/thunder[1-3]|mob\/zombie\/(?:say[1-3]|hurt[12]|step[1-5]|death|remedy|unfect)|random\/click)$/;

// These are numbered vanilla files, not directory renames. In particular Java
// 1.21.6 moved squid/horse sounds back to mob/ but NOT cow milk.
const ROLE = /^(?:entity|mob)\/(cow\/milk[1-3]|horse\/eat[1-5]|guardian\/(?:guardian_idle|ambient)[1-4]|(?:glow_)?squid\/(?:ambient[1-5]|death[1-3]|hurt[1-4]|squirt[1-3])|pufferfish\/(?:flop[1-4]|(?:blow_up|blow_out|death|hurt|sting)[12])|rabbit\/attack[1-4])$/;

// Java 1.11 lowercased these two physical names. Bedrock still uses largeBlast.
function fireworkFile(stem: string, target: SoundVersion) {
  if (!/^fireworks\/largeblast(?:_far)?1$/i.test(stem)) return;
  const lower = stem.toLowerCase();
  return 'packFormat' in target && target.packFormat >= 3 ? lower : lower.replace('blast', 'Blast');
}

function defaultFile(role: string, version: SoundVersion): string | undefined {
  const glow = role.startsWith('glow_squid/');
  const ink = role.startsWith('squid/squirt');
  const puffer = role.startsWith('pufferfish/');
  if ('packFormat' in version) {
    const format = version.packFormat;
    if (role.startsWith('guardian/')) {
      return format === 1 || format >= 63 ? 'mob/' + role.replace('ambient', 'guardian_idle') : 'entity/' + role;
    }
    if (format < (glow ? 7 : ink || puffer ? 4 : 2)) return;
    return (format >= 63 && !role.startsWith('cow/') ? 'mob/' : 'entity/') + role;
  }
  if (role.startsWith('rabbit/')) return;
  if (puffer && (version.id !== '1.26.70' || !/^pufferfish\/(death|hurt|flop)/.test(role))) return;
  if ((glow || ink) && compareBedrockVersion(version.minEngineVersion, [1, 18, 0]) < 0) return;
  return 'mob/' + role;
}

// Java 1.13 and 1.14 both use format 4. The actual version, not the
// pack format, selects the button's file. Blocks keep using random/click.
function buttonFile(v: SoundVersion) {
  if (!('packFormat' in v) || v.packFormat < 4 || v.id === '1.13.0') return 'random/click';
  if (v.packFormat > 4 || v.id === '1.14.0') return 'random/click_stereo';
}

function javaNamingEra(format: number, id?: string) {
  if (format <= 3) return format; // 1.8 events, 1.9 events, then 1.11 lowercase paths
  if (isPre116ModernJavaSounds(format, id)) return 4; // zombie_pigman
  return format < 63 ? 5 : 63; // zombified_piglin, then 1.21.6 file moves
}

function migrateBedrockDefinitions(raw: string, target: BedrockVersion, warn: (message: string) => void): string | null {
  let data: any;
  try {
    data = parseJsonc(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const wrapped = Object.hasOwn(data, 'sound_definitions');
  if (!wrapped && Object.hasOwn(data, 'format_version')) return null;
  const defs = wrapped ? data.sound_definitions : data;
  if (!defs || typeof defs !== 'object' || Array.isArray(defs)) return null;
  if (Object.keys(defs).some(id => missingBedrockTrigger(id, target.minEngineVersion))) warn(NO_ROLE);
  const flat = flatBedrockSounds(target.minEngineVersion);
  if (flat && !wrapped) return raw;
  if (!flat && wrapped && typeof data.format_version === 'string' &&
      compareBedrockVersion(data.format_version.split('.').map(Number) as [number, number, number], target.minEngineVersion) <= 0) return raw;
  return JSON.stringify(flat ? defs : { format_version: '1.14.0', sound_definitions: defs }, null, 2);
}

/** Plan references before the sorted conversion loop releases each input file. */
export function planSoundReferences(
  files: Iterable<[string, Uint8Array]>, source: SoundVersion, target: JavaVersion | BedrockVersion
) {
  const changes = new Map<string, SoundChange>();
  const fromJava = 'packFormat' in source;
  const toJava = 'packFormat' in target;
  if (fromJava === toJava && source.id === target.id) return changes;

  const prefix = fromJava ? JAVA + '/' : 'sounds/';
  const names = new Map<string, string[]>();
  const namespaces: [string, Uint8Array][] = [];
  let root: string | undefined;
  let metadata: [string, Uint8Array] | undefined;
  for (const [path, bytes] of files) {
    if (path === 'sounds.json' && !fromJava && toJava) root = strFromU8(bytes);
    const key = path.toLowerCase();
    if (key === (fromJava ? JAVA + '.json' : DEFINITIONS)) {
      if (metadata) {
        changes.set(path, { skip: 'Duplicate sound definitions; kept the first sorted file' });
      } else metadata = [path, bytes];
    } else if (fromJava && toJava && /^assets\/[a-z0-9_.-]+\/sounds\.json$/.test(key)) {
      namespaces.push([path, bytes]);
    } else if (key.startsWith(prefix) && /\.(ogg|wav|mp3|fsb)$/.test(key)) {
      const stem = key.slice(prefix.length, -4);
      const group = names.get(stem);
      if (group) group.push(path);
      else names.set(stem, [path]);
    }
  }
  if (root !== undefined) changes.set('sounds.json', { skip: 'Bedrock sound triggers require matching definitions' });
  const rename = new Map<string, string>();
  const warnings = new Set<string>();
  const warn = (message: string) => { warnings.add(message); };
  const unverified = [source, target].some(v => !('packFormat' in v) &&
    (!BEDROCK_VERSIONS.some(known => known.id === v.id) || v.id === '1.17.0' || v.id === '1.26.71'));

  for (const [name, paths] of names) {
    if (unverified) {
      for (const path of paths) changes.set(path, { warning: NO_ROLE });
      continue;
    }
    const firework = fireworkFile(name, target);
    if (firework) {
      rename.set(name, firework);
      continue;
    }
    const role = ROLE.exec(name)?.[1].replace('guardian_idle', 'ambient');
    if (!role || defaultFile(role, source) !== name) {
      const painting = /^entity\/painting\/(place[1-4]|break[1-3])$/.test(name);
      const supportsPainting = toJava ? target.packFormat > 1 : target.id === '1.26.70';
      if ((painting && !supportsPainting) || (!metadata && fromJava !== toJava &&
          !painting && !SHARED_FILES.test(name) && name !== buttonFile(source))) {
        for (const path of paths) changes.set(path, { warning: NO_ROLE });
      }
      continue;
    }
    const next = defaultFile(role, target);
    if (!next) {
      for (const path of paths) changes.set(path, { warning: NO_ROLE });
    } else if (next !== name) {
      rename.set(name, next);
      if (names.has(next)) {
        // The inactive alias can carry independent custom audio. The previous
        // vanilla slot is free, so swap instead of overwriting or mixing them.
        rename.set(next, name);
      }
    }
  }
  for (const [name, dest] of rename) {
    // Give every encoding the same stem. The audio processor then gives
    // a native OGG priority over its WAV/MP3 fallback, as before migration.
    for (const path of names.get(name)!) changes.set(path, {
      target: (toJava ? JAVA + '/' : 'sounds/') + dest + path.slice(-4).toLowerCase(),
      warning: name !== dest && names.has(dest) ? ALIAS : undefined,
    });
  }
  const button = buttonFile(source);
  const buttonPath = button && names.get(button)?.find(path => /\.ogg$/i.test(path));
  const addClick = buttonPath && !unverified && button !== buttonFile(target);
  const targetPath = toJava ? JAVA + '.json' : DEFINITIONS;
  // Only supply the button event when the pack did not supply one. Renaming
  // the shared physical click would also change dispensers and pressure plates.
  function withClick(result?: string) {
    const data = result ? JSON.parse(result) : !toJava && !flatBedrockSounds(target.minEngineVersion)
      ? { format_version: '1.14.0', sound_definitions: {} } : {};
    const events = !toJava && data.sound_definitions ? data.sound_definitions : data;
    const id = toJava ? target.packFormat === 1 ? 'gui.button.press' : 'ui.button.click' : 'random.click';
    if (Object.hasOwn(events, id)) return result!;
    events[id] = toJava
      ? { replace: true, ...(target.packFormat === 1 ? { category: 'master' } : {}), sounds: [button] }
      : { category: 'ui', sounds: ['sounds/' + button] };
    if (!toJava) warn(SHARED_CLICK);
    return JSON.stringify(data, null, 2);
  }
  const file = (name: string) => {
    const firework = fireworkFile(name, target);
    if (firework && !unverified) return firework;
    if (!names.has(name)) {
      warn('Some sound files are missing or depend on a lower pack');
      const role = ROLE.exec(name)?.[1].replace('guardian_idle', 'ambient');
      if (role && !unverified && defaultFile(role, source) === name) return defaultFile(role, target) ?? name;
    }
    return rename.get(name) ?? name;
  };
  if (fromJava && toJava) {
    const a = source.packFormat, b = target.packFormat;
    const mayLoseGlowSquid = a >= 7 && b < 7;
    if (!addClick && !mayLoseGlowSquid && javaNamingEra(a, source.id) === javaNamingEra(b, target.id)) return changes;
    for (const [path, bytes] of namespaces) {
      const raw = strFromU8(bytes);
      const updated = migrateJavaSounds(raw, a, b, {
        sourceVersionId: source.id, targetVersionId: target.id, file, warn, otherNamespace: true,
      });
      if (updated === null) warn('Invalid namespaced sounds.json preserved');
      if (warnings.size || updated !== raw) changes.set(path, {
        bytes: updated === null ? bytes : strToU8(updated), warning: [...warnings].join('; ') || undefined,
      });
      warnings.clear();
    }
  }
  if (!metadata) {
    if (buttonPath && addClick) changes.set(buttonPath, {
      extraDefinition: { path: targetPath, bytes: strToU8(withClick()) },
      warning: !toJava ? SHARED_CLICK : undefined,
    });
    return changes;
  }
  const [path, bytes] = metadata;
  const raw = strFromU8(bytes);
  let result: string | null;
  if (fromJava && !toJava) {
    result = javaToBedrockSounds(raw, { sourcePackFormat: source.packFormat, targetBedrockMinEngine: target.minEngineVersion, file, warn });
  } else if (!fromJava && toJava) {
    result = bedrockToJavaSounds(raw, {
      sourceBedrockId: source.id, targetPackFormat: target.packFormat, targetVersionId: target.id, root, file, warn,
    });
  } else if (fromJava && toJava) {
    result = migrateJavaSounds(raw, source.packFormat, target.packFormat, {
      sourceVersionId: source.id, targetVersionId: target.id, file, warn,
    });
  } else {
    if (toJava || unverified) {
      changes.set(path, { warning: NO_ROLE });
      return changes;
    }
    result = migrateBedrockDefinitions(raw, target, warn);
  }
  if (result === null) {
    changes.set(path, { skip: [...warnings].join('; ') ||
      (fromJava ? 'Invalid sounds.json format' : 'Invalid sound_definitions.json format') });
    return changes;
  }
  if (unverified) warn(NO_ROLE);
  if (root !== undefined) changes.set('sounds.json', {
    skip: 'Only supported Bedrock triggers with matching definitions can be folded into Java sounds.json',
  });
  changes.set(path, {
    target: targetPath, bytes: strToU8(addClick ? withClick(result) : result),
    warning: [...warnings].join('; ') || undefined,
  });
  return changes;
}
