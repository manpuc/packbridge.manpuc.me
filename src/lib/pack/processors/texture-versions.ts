import ranges from './texture-versions.tsv?raw';
import { BEDROCK_VERSIONS, JAVA_VERSIONS } from '../versions';

// Direct PNG/TGA stems only. Indices run newest first. A +item/+block flag
// means the item's entry point or blockstate has exactly the same lifetime
// in all 32 Java samples. Texture presence alone says nothing about a model.
const java = new Map(JAVA_VERSIONS.map((v, i) => [v.id, i]));
const bedrock = new Map(BEDROCK_VERSIONS.map((v, i) => [v.id, i]));
type Interval = [number, number];
const periods = new Map<string, Interval>();
const roles = new Map<string, Interval>();
for (const row of ranges.trim().split(/\r?\n/)) {
  const [edition, tags, first, last, names] = row.split('\t');
  const [kind, ...bindings] = tags.split('+');
  const versions = edition === 'JE' ? java : bedrock;
  const interval: Interval = [versions.get(last)!, versions.get(first)!];
  for (const name of names.split(' ')) {
    periods.set(edition + '/' + kind + '/' + name, interval);
    for (const binding of bindings) roles.set(binding + '/' + name, interval);
  }
}

export function predatesJavaRole(id: string, from: string | undefined, to: string, dest: string): boolean {
  if (!from || !to) return false;
  const source = java.get(from), target = java.get(to);
  // The held spear and hydration state models share the parent role's lifetime.
  const period = /^block\/dried_ghast(?:_hydration_[0-3])?$|^item\/dried_ghast$/.test(id)
    ? periods.get('JE/block/dried_ghast_hydration_0_north')
    : roles.get(id.replace(/_spear_in_hand$/, '_spear').replace(/^block\/creaking_heart(?:_(?:awake|active|dormant))?(?:_horizontal)?$/, 'block/creaking_heart'));
  const destination = id === dest ? period : roles.get(dest);
  return !!period && !!destination && source !== undefined && target !== undefined &&
    source >= period[0] && source <= period[1] && target > destination[1];
}

function sprite(path: string) {
  const match = /^(assets\/minecraft\/)?textures\/(item|block)s?\/([^/]+?)\.(?:png|tga)(?:\.mcmeta)?$/.exec(path);
  if (!match) return;
  const je = !!match[1];
  const name = match[3].replace(je ? /_[ns]$/ : /_(?:normal|mers?|heightmap)$/, '');
  return { versions: je ? java : bedrock, period: periods.get((je ? 'JE/' : 'BE/') + match[2] + '/' + name) };
}

/** Only use a known absence. Never infer renderer support from presence. */
export function unavailableSprite(path: string, version?: string): boolean {
  if (!version || version === '1.26.71') return false;
  const file = sprite(path);
  if (!file?.period || (version === '1.17.0' && file.versions === bedrock)) return false;
  const index = file.versions.get(version);
  return index !== undefined && (index < file.period[0] || index > file.period[1]);
}

export function unverifiedFallback(src: string, dest: string): boolean {
  const output = sprite(dest);
  return !!output && !output.period && !!sprite(src)?.period;
}
