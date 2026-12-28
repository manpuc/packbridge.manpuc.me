import { isUnsafeObjectKey } from './metadata';
import type { PackIndex } from './pack-input';
import type { ConversionOptions } from './types';

export interface Subpack {
  folderName: string;
  name: string;
  memoryTier?: number;
  memoryPerformanceTier?: number;
}

export type AppliedSubpack = ({ mode: 'selected' } & Subpack) | { mode: 'base-only' };
export type InvalidSubpack = {
  folderName: string;
  reason: 'subpackMissing' | 'subpackInvalid' | 'subpackAmbiguous';
};
export type SubpackSkip = 'subpackUndeclared' | 'subpackUnselected' | 'subpackBaseExcluded' |
  'subpackOverridden' | 'subpackInvalid';

const layer = /^subpacks\/([^/]+)\/(.*)$/i;
const invalidRelativePath = /^[a-z]:|(?:^|\/)\.{0,2}\//i;

// The manifest defines the choices. Do not infer the player's device,
// preference or even the existence of an empty folder from its display name.
export function inspectSubpacks({ root, fileKeys, directoryKeys = [] }: PackIndex, manifest?: Record<string, unknown>) {
  const raw = manifest?.subpacks;
  const entries: unknown[] = Array.isArray(raw) ? raw : [];
  const validSubpacks: Subpack[] = [];
  const invalidFolders: InvalidSubpack[] = [];
  if (raw !== undefined && !Array.isArray(raw)) invalidFolders.push({ folderName: '', reason: 'subpackInvalid' });
  if (entries.length) {
    const folders = new Map<string, string>();
    const ambiguous = new Set<string>();
    const paths = new Set<string>();
    for (const key of [...directoryKeys, ...fileKeys]) {
      if (!key.startsWith(root)) continue;
      const match = layer.exec(key.slice(root.length));
      if (!match) continue;
      const [, folder, rel] = match;
      if (invalidRelativePath.test(rel)) continue;
      const id = folder.toLowerCase();
      const path = id + '/' + rel.toLowerCase();
      if ((folders.has(id) && folders.get(id) !== folder) || paths.has(path)) ambiguous.add(id);
      folders.set(id, folder);
      paths.add(path);
    }
    const declared = new Set<string>();
    for (const entry of entries) {
      const folder = (entry as { folder_name?: unknown } | null)?.folder_name;
      if (typeof folder !== 'string') continue;
      const id = folder.toLowerCase();
      if (declared.has(id)) ambiguous.add(id);
      declared.add(id);
    }
    for (const item of entries) {
      const entry = item as Record<string, unknown> | null;
      const folderName = typeof entry?.folder_name === 'string' ? entry.folder_name : '';
      const id = folderName.toLowerCase();
      if (!folderName || folderName.trim() !== folderName || /[\\/:\u0000-\u001f\u007f]/.test(folderName) ||
          folderName === '.' || folderName === '..' || isUnsafeObjectKey(folderName)) {
        invalidFolders.push({ folderName: '', reason: 'subpackInvalid' });
      } else if (ambiguous.has(id)) {
        invalidFolders.push({ folderName, reason: 'subpackAmbiguous' });
      } else if (folders.get(id) !== folderName) {
        invalidFolders.push({ folderName, reason: 'subpackMissing' });
      } else {
        const name = typeof entry?.name === 'string' ? entry.name.replace(/\s+/g, ' ').trim() : '';
        const tier = entry?.memory_tier;
        const perf = entry?.memory_performance_tier;
        const choice: Subpack = { folderName, name: name || folderName };
        if (typeof tier === 'number' && Number.isSafeInteger(tier) && tier >= 0) choice.memoryTier = tier;
        if (manifest?.format_version === 3 && typeof perf === 'number' && Number.isInteger(perf) && perf >= 1 && perf <= 5) {
          choice.memoryPerformanceTier = perf;
        }
        validSubpacks.push(choice);
      }
    }
  }
  return { declaredCount: entries.length, validSubpacks, invalidFolders,
    hasMismatch: !!invalidFolders.length && validSubpacks.length === 0 };
}

type Subpacks = ReturnType<typeof inspectSubpacks>;
type Selection = { applied?: AppliedSubpack; error?: 'SUBPACK_REQUIRED' | 'SUBPACK_INVALID' | 'SUBPACK_MISSING' };

export function selectSubpack(index: Subpacks, options: Pick<ConversionOptions, 'selectedSubpackFolder' | 'extractBaseOnly'>): Selection {
  const { validSubpacks, hasMismatch } = index;
  if (options.extractBaseOnly !== undefined && typeof options.extractBaseOnly !== 'boolean') {
    return { error: 'SUBPACK_INVALID' };
  }
  if (options.extractBaseOnly) {
    return index.declaredCount || hasMismatch ? { applied: { mode: 'base-only' } } : { error: 'SUBPACK_INVALID' };
  }
  if (hasMismatch) return { error: 'SUBPACK_MISSING' };
  const folder = options.selectedSubpackFolder;
  if (folder == null && !validSubpacks.length) return {};
  if (folder == null && validSubpacks.length > 1) return { error: 'SUBPACK_REQUIRED' };
  const choice = folder == null ? validSubpacks[0] : validSubpacks.find(s => s.folderName === folder);
  return choice ? { applied: { mode: 'selected', ...choice } } : { error: 'SUBPACK_INVALID' };
}

export const subpackReasons: Record<SubpackSkip, string> = {
  subpackUndeclared: 'Undeclared subpack',
  subpackUnselected: 'Subpack not selected',
  subpackOverridden: 'Base file overridden by selected subpack',
  subpackBaseExcluded: 'Excluded by base-only extraction',
  subpackInvalid: 'Invalid subpack declaration or path',
};

// Flatten once before any atlas, texture_set, model or animation reader.
// Like Java overlays, preserve physical filenames for the report.
export function applySubpack(
  root: string, paths: string[], files: Record<string, Uint8Array>, index: Subpacks,
  applied: AppliedSubpack | undefined, skip: (path: string, reason: SubpackSkip) => void,
) {
  if (!paths.some(path => path.startsWith(root) && /^subpacks\//i.test(path.slice(root.length)))) return;
  const valid = new Set(index.validSubpacks.map(s => s.folderName));
  const invalid = new Set(index.invalidFolders.map(s => s.folderName));
  const selected = new Set<string>();
  const originals = new Map<string, string>();
  for (const path of paths) {
    if (!path.startsWith(root)) continue;
    const rel = path.slice(root.length);
    if (!/^subpacks\//i.test(rel)) continue;
    const match = layer.exec(rel);
    const folder = match?.[1] ?? '';
    const name = match?.[2];
    if (applied?.mode === 'base-only') skip(path, 'subpackBaseExcluded');
    else if (!name || invalid.has(folder) || invalidRelativePath.test(name) ||
        /^(?:subpacks\/|manifest\.json$|pack\.mcmeta$)/i.test(name)) {
      skip(path, 'subpackInvalid');
    } else if (!valid.has(folder)) skip(path, 'subpackUndeclared');
    else if (folder !== applied?.folderName) skip(path, 'subpackUnselected');
    else {
      selected.add(name.toLowerCase());
      originals.set(root + name, path);
      continue;
    }
    delete files[path];
  }
  for (const path of paths) {
    if (path.startsWith(root) && selected.has(path.slice(root.length).toLowerCase())) {
      skip(path, 'subpackOverridden');
      delete files[path];
    }
  }
  for (const [dest, path] of originals) {
    files[dest] = files[path];
    delete files[path];
  }
  return originals;
}
