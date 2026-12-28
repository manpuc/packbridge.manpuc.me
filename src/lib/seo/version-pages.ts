import type { Language } from '../i18n/config';
import type { ConversionDirection, PackType } from '../pack/types';
import { BEDROCK_VERSIONS, JAVA_VERSIONS } from '../pack/versions';
import type { NoteKey } from './version-notes';

// Page labels are fixed, even when the converter's default versions change.
function version(edition: PackType, label: string, id = label) {
  const versions = edition === 'java' ? JAVA_VERSIONS : BEDROCK_VERSIONS;
  const index = versions.findIndex(v => v.id === id);
  if (index < 0) throw new Error(`Unknown ${edition} version: ${id}`);
  return { edition, label, id, index };
}

const j264 = version('java', '26.4', '26.4.0');
const j263 = version('java', '26.3', '26.3.0');
const j121 = version('java', '1.21.4');
const j1204 = version('java', '1.20.4', '1.20.3');
const j1201 = version('java', '1.20.1', '1.20.0');
const j116 = version('java', '1.16.5', '1.16.2');
const j112 = version('java', '1.12.2');
const j18 = version('java', '1.8.x', '1.8.0');
const b267 = version('bedrock', '26.7', '1.26.70');
const b266 = version('bedrock', '26.6', '1.26.60');
const b121 = version('bedrock', '1.21.50');
const b120 = version('bedrock', '1.20.80');
const b116 = version('bedrock', '1.16.0');

type Version = ReturnType<typeof version>;
type Notes = [NoteKey, NoteKey] | [NoteKey, NoteKey, NoteKey];

export interface VersionPageSpec {
  from: Version;
  to: Version;
  direction: ConversionDirection;
  pairSlug: string;
  kind: 'port' | 'update' | 'downgrade';
  notes: Notes;
}

function page(from: Version, to: Version, notes: Notes, pairSlug = `${from.label}-to-${to.label}`): VersionPageSpec {
  return {
    from, to, notes, pairSlug,
    direction: `${from.edition}-to-${to.edition}`,
    kind: from.edition !== to.edition ? 'port' : from.index > to.index ? 'update' : 'downgrade',
  };
}

// Keep the existing short Bedrock URLs only where they were already published.
const pages = [
  page(j264, b267, ['icicles', 'rain']),
  page(b267, j264, ['subpack', 'moonSplit', 'rain']),
  page(j263, b266, ['leather', 'interface']),
  page(b266, j263, ['subpack', 'moonSplit']),
  page(j263, b267, ['newIce', 'leather']),
  page(b267, j263, ['oldIce', 'moonSplit']),
  page(j264, b266, ['experimentalIce', 'rain']),
  page(b266, j264, ['experimentalIce', 'subpack']),
  page(j263, j264, ['menus', 'newIce']),
  page(j264, j263, ['oldIce', 'menus']),
  page(b266, b267, ['experimentalIce', 'keepVariants']),
  page(b267, b266, ['experimentalIce', 'olderBlocks']),
  page(j121, b121, ['garden', 'itemModels'], '1.21.4-to-1.21.5'),
  page(b121, j121, ['garden', 'slots'], '1.21.5-to-1.21.4'),
  page(j121, b267, ['itemModels', 'newIce']),
  page(b267, j121, ['oldIce', 'slots']),
  page(j121, j264, ['moonSplit', 'garden']),
  page(j264, j121, ['moonJoin', 'garden']),
  page(b121, b267, ['eggs', 'newIce'], '1.21.5-to-26.7'),
  page(b267, b121, ['eggs', 'oldIce']),
  page(j1204, b120, ['splitGui', 'wolves'], '1.20.4-to-1.20.8'),
  page(b120, j1204, ['olderWolves', 'furnace'], '1.20.8-to-1.20.4'),
  page(j1201, b267, ['sheetGui', 'wolves']),
  page(b267, j1201, ['olderWolves', 'subpack', 'oldMenu']),
  page(j1201, j264, ['splitGui', 'furnace']),
  page(j264, j1201, ['oldMenu', 'olderWolves']),
  page(b120, b267, ['magma', 'eggs']),
  page(b267, b120, ['magma', 'oldHearts']),
  page(j116, b116, ['sheetGui', 'legacyBedrock'], '1.16.5-to-1.16.2'),
  page(b116, j116, ['legacyBedrock', 'oldMenu'], '1.16.2-to-1.16.5'),
  page(j116, b267, ['sheetGui', 'newIce']),
  page(b267, j116, ['oldMenu', 'olderBlocks']),
  page(j116, j264, ['splitGui', 'moonSplit']),
  page(j264, j116, ['moonJoin', 'oldMenu']),
  page(b116, b267, ['legacyBedrock', 'wolves', 'keepVariants']),
  page(j112, b267, ['source12', 'beds', 'rain']),
  page(b267, j112, ['beds', 'olderBlocks', 'rain']),
  page(j112, j264, ['source12', 'renames', 'bedParts']),
  page(j264, j112, ['renames', 'olderBlocks', 'water']),
  page(j18, b267, ['source8', 'itemModels']),
  page(b267, j18, ['target8', 'olderBlocks']),
  page(j18, j264, ['source8', 'renames', 'splitGui']),
  page(j264, j18, ['target8', 'renames', 'olderBlocks']),
];

export function getAllVersionPages() {
  return pages;
}

export function getRelatedVersionPages(spec: VersionPageSpec) {
  const reversePair = pages.find(p =>
    p.from.edition === spec.to.edition && p.to.edition === spec.from.edition &&
    p.from.id === spec.to.id && p.to.id === spec.from.id
  );
  const distance = (p: VersionPageSpec) =>
    Math.abs(p.from.index - spec.from.index) + Math.abs(p.to.index - spec.to.index);
  const sameDirectionPairs = pages
    .filter(p => p.direction === spec.direction && p.pairSlug !== spec.pairSlug && p !== reversePair)
    .sort((a, b) => distance(a) - distance(b))
    .slice(0, 2);
  return { reversePair, sameDirectionPairs };
}

export function getVersionPageHref(lang: Language, spec: VersionPageSpec): string {
  return `/${lang}/convert/${spec.direction}/${spec.pairSlug}`;
}

export function getConvertHubHref(lang: Language): string {
  return `/${lang}/convert`;
}
