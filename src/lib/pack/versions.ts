import type { ConversionDirection, PackType } from './types';

export interface JavaVersion {
  id: string;
  name: string;
  packFormat: number;
}

export interface BedrockVersion {
  id: string;
  name: string;
  minEngineVersion: [number, number, number];
}

export const JAVA_VERSIONS: JavaVersion[] = [
  { id: '26.4.0', name: '26.4 - 26.4.1', packFormat: 104 },
  { id: '26.3.0', name: '26.3', packFormat: 97 },
  { id: '26.2.0', name: '26.2', packFormat: 88 },
  { id: '26.1.0', name: '26.1', packFormat: 84 },
  { id: '1.21.11', name: '1.21.11', packFormat: 75 },
  { id: '1.21.9', name: '1.21.9 - 1.21.10', packFormat: 69 },
  { id: '1.21.7', name: '1.21.7 - 1.21.8', packFormat: 64 },
  { id: '1.21.6', name: '1.21.6', packFormat: 63 },
  { id: '1.21.5', name: '1.21.5', packFormat: 55 },
  { id: '1.21.4', name: '1.21.4', packFormat: 46 },
  { id: '1.21.2', name: '1.21.2 - 1.21.3', packFormat: 42 },
  { id: '1.21.0', name: '1.21.0 - 1.21.1', packFormat: 34 },
  { id: '1.20.5', name: '1.20.5 - 1.20.6', packFormat: 32 },
  { id: '1.20.3', name: '1.20.3 - 1.20.4', packFormat: 22 },
  { id: '1.20.2', name: '1.20.2', packFormat: 18 },
  { id: '1.20.0', name: '1.20.0 - 1.20.1', packFormat: 15 },
  { id: '1.19.4', name: '1.19.4', packFormat: 13 },
  { id: '1.19.3', name: '1.19.3', packFormat: 12 },
  { id: '1.19.0', name: '1.19.0 - 1.19.2', packFormat: 9 },
  { id: '1.18.2', name: '1.18.2', packFormat: 8 },
  { id: '1.18.0', name: '1.18.0 - 1.18.1', packFormat: 8 },
  { id: '1.17.0', name: '1.17.x', packFormat: 7 },
  { id: '1.16.2', name: '1.16.2 - 1.16.5', packFormat: 6 },
  { id: '1.16.0', name: '1.16.0 - 1.16.1', packFormat: 5 },
  { id: '1.15.0', name: '1.15.x', packFormat: 5 },
  { id: '1.14.0', name: '1.14.x', packFormat: 4 },
  { id: '1.13.0', name: '1.13.x', packFormat: 4 },
  { id: '1.12.2', name: '1.12.x', packFormat: 3 },
  { id: '1.11.0', name: '1.11.x', packFormat: 3 },
  { id: '1.10.0', name: '1.10.x', packFormat: 2 },
  { id: '1.9.0', name: '1.9.x', packFormat: 2 },
  { id: '1.8.0', name: '1.8.x', packFormat: 1 },
];

export const BEDROCK_VERSIONS: BedrockVersion[] = [
  { id: '1.26.71', name: '26.x (1.26.71)', minEngineVersion: [1, 26, 71] },
  { id: '1.26.70', name: '26.x (1.26.70)', minEngineVersion: [1, 26, 70] },
  { id: '1.26.60', name: '26.x (1.26.60)', minEngineVersion: [1, 26, 60] },
  { id: '1.26.50', name: '26.x (1.26.50)', minEngineVersion: [1, 26, 50] },
  { id: '1.21.50', name: '1.21.50+', minEngineVersion: [1, 21, 50] },
  { id: '1.21.0', name: '1.21.0', minEngineVersion: [1, 21, 0] },
  { id: '1.20.80', name: '1.20.80', minEngineVersion: [1, 20, 80] },
  { id: '1.20.50', name: '1.20.50', minEngineVersion: [1, 20, 50] },
  { id: '1.20.0', name: '1.20.0', minEngineVersion: [1, 20, 0] },
  { id: '1.19.0', name: '1.19.0', minEngineVersion: [1, 19, 0] },
  { id: '1.18.0', name: '1.18.0', minEngineVersion: [1, 18, 0] },
  { id: '1.17.0', name: '1.17.0', minEngineVersion: [1, 17, 0] },
  { id: '1.16.0', name: '1.16.0', minEngineVersion: [1, 16, 0] },
  { id: '1.14.0', name: '1.14.0', minEngineVersion: [1, 14, 0] },
  { id: '1.12.0', name: '1.12.0', minEngineVersion: [1, 12, 0] },
];

export const DEFAULT_JAVA_VERSION_ID = '26.4.0';
export const DEFAULT_BEDROCK_VERSION_ID = '1.26.70';

export function resolveTargetVersionAfterDetect(
  direction: ConversionDirection,
  sourceEdition: 'java' | 'bedrock',
  detectedVersionId: string,
  currentTargetVersionId: string,
  isManuallySelected: boolean,
  initialTargetVersionId?: string
): string {
  if (direction === 'java-to-bedrock' && sourceEdition === 'java') {
    return detectedVersionId;
  }
  if (direction === 'bedrock-to-java' && sourceEdition === 'bedrock') {
    return detectedVersionId;
  }
  if (direction === 'java-to-java' && sourceEdition === 'java') {
    return isManuallySelected ? currentTargetVersionId : initialTargetVersionId ?? DEFAULT_JAVA_VERSION_ID;
  }
  if (direction === 'bedrock-to-bedrock' && sourceEdition === 'bedrock') {
    return isManuallySelected ? currentTargetVersionId : initialTargetVersionId ?? DEFAULT_BEDROCK_VERSION_ID;
  }
  return currentTargetVersionId;
}

export function getJavaVersionByPackFormat(format: number): string | null {
  // JAVA_VERSIONS は降順（新しい順）に並んでいるため、
  // 指定された format 以下の最初のフォーマットを見つける
  return JAVA_VERSIONS.find(v => v.packFormat <= format)?.id ?? null;
}

export function getBedrockVersionByEngineVersion(version: number[]): string | null {
  if (!version || version.length < 3) return null;
  if (!version.slice(0, 3).every(n => typeof n === 'number' && Number.isFinite(n))) return null;
  // BEDROCK_VERSIONS も降順に並んでいるため、
  // 指定された version 以下の最初のバージョン（最も近い過去バージョンまたは完全一致）を見つける
  return BEDROCK_VERSIONS.find(v => {
    for (let i = 0; i < 3; i++) {
      if (version[i] > v.minEngineVersion[i]) return true;
      if (version[i] < v.minEngineVersion[i]) return false;
    }
    return true; // 完全に一致する場合
  })?.id ?? null;
}

// 1.20.2 ranges contain two majors. From 1.21.9 each endpoint is a
// [major, minor] pair. An omitted maximum minor covers all minor releases.
function integer(n: unknown): n is number {
  return Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 0x7fffffff;
}

function endpoint(value: unknown, fallback: number) {
  const parts = Array.isArray(value) ? value : [value];
  if (parts.length < 1 || parts.length > 2 || !parts.every(integer) || !parts[0]) return;
  return { major: parts[0] as number, minor: (parts[1] ?? fallback) as number };
}

export function javaFormatRange(data: Record<string, unknown>, overlay = false) {
  const modern = 'min_format' in data || 'max_format' in data;
  const legacy = overlay ? data.formats : data.supported_formats;
  const pair = legacy && typeof legacy === 'object' && !Array.isArray(legacy)
    ? [(legacy as Record<string, unknown>).min_inclusive, (legacy as Record<string, unknown>).max_inclusive]
    : legacy === undefined && !overlay ? data.pack_format : legacy;
  const [lo, hi] = Array.isArray(pair) ? pair : [pair, pair];
  const validLegacy = (!Array.isArray(pair) || pair.length === 2) &&
    integer(lo) && integer(hi) && lo > 0 && lo <= hi &&
    (overlay || (integer(data.pack_format) && lo <= data.pack_format && data.pack_format <= hi));
  const min = endpoint(modern ? data.min_format : lo, 0);
  const max = endpoint(modern ? data.max_format : hi, 0x7fffffff);
  if (!min || !max || min.major > max.major || (min.major === max.major && min.minor > max.minor)) return;
  if (modern) {
    if (min.major < 65 && (!validLegacy || legacy === undefined)) return;
    if (!overlay && min.major >= 65 && legacy !== undefined) return;
    if (data.pack_format !== undefined && (!integer(data.pack_format) || !data.pack_format)) return;
  } else if (!validLegacy) return;

  const matches = (major: number) => {
    if (major < min.major || major > max.major) return false;
    if (major < 18) return !overlay && major === data.pack_format;
    if (major < 65) return validLegacy && major >= lo && major <= hi;
    if (!modern) return !overlay && major === data.pack_format;
    const minor = major === 97 ? 1 : 0;
    return (major > min.major || (major === min.major && minor >= min.minor)) &&
      (major < max.major || (major === max.major && minor <= max.minor));
  };
  return { min: min.major, max: max.major, matches, incomplete: !modern && max.major >= 65 };
}

export function extractPackFormat(pack: Record<string, any> | undefined | null): number | null {
  if (!pack || typeof pack !== 'object') return null;
  const toNum = (v: unknown): number | null =>
    typeof v === 'number' ? v : (Array.isArray(v) && typeof v[0] === 'number' ? v[0] : null);
  const maxFmt = toNum(pack.max_format);
  if (maxFmt !== null) return maxFmt;
  const sf = pack.supported_formats;
  if (Array.isArray(sf) && typeof sf[sf.length - 1] === 'number') return sf[sf.length - 1];
  if (sf && typeof sf === 'object' && typeof sf.max_inclusive === 'number') return sf.max_inclusive;
  return toNum(pack.pack_format) ?? toNum(pack.min_format);
}

export function extractMinPackFormat(pack: Record<string, any> | undefined | null): number | null {
  if (!pack || typeof pack !== 'object') return null;
  const toNum = (v: unknown): number | null =>
    typeof v === 'number' ? v : (Array.isArray(v) && typeof v[0] === 'number' ? v[0] : null);
  const candidates: number[] = [];
  const minFmt = toNum(pack.min_format);
  if (minFmt !== null) candidates.push(minFmt);
  const sf = pack.supported_formats;
  if (Array.isArray(sf) && typeof sf[0] === 'number') candidates.push(sf[0]);
  else if (sf && typeof sf === 'object' && typeof sf.min_inclusive === 'number') candidates.push(sf.min_inclusive);
  const pf = toNum(pack.pack_format);
  if (pf !== null) candidates.push(pf);
  return candidates.length > 0 ? Math.min(...candidates) : null;
}

export function detectEditionAutoSwitch(direction: ConversionDirection, editions: PackType[]): ConversionDirection | null {
  if (editions.length !== 1 || direction.startsWith(editions[0])) return null;
  const same = direction === 'java-to-java' || direction === 'bedrock-to-bedrock';
  if (editions[0] === 'java') return same ? 'java-to-java' : 'java-to-bedrock';
  return same ? 'bedrock-to-bedrock' : 'bedrock-to-java';
}

