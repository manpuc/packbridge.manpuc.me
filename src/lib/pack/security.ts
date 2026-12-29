/**
 * Security, sanitization, and DoS protection utilities for resource pack processing
 */

import { unzipSync, strFromU8 } from 'fflate';
import { isUnsafeObjectKey } from './metadata';
import { MAX_PACK_METADATA_BYTES, packRoot, type PackIndex } from './pack-input';

export const MAX_SAFE_FILE_COUNT = 25_000;
export const MAX_SAFE_ENTRY_COUNT = 30_000;
export const MAX_SAFE_UNCOMPRESSED_BYTES = 1024 * 1024 * 1024; // 1 GB safe limit to avoid tab OOM
export const MAX_SAFE_COMPRESSION_RATIO = 100; // e.g. 50MB compressing to <500KB is suspicious
// Advisory only. ZIP limits apply regardless of device or conversion options.
export const LARGE_PACK_BYTES = 64 * 1024 * 1024;
export const LARGE_PACK_ENTRIES = 20_000;
export const MAX_PRELOAD_BUFFER_BYTES = 100 * 1024 * 1024; // 100 MB cap for preloading input buffer

export type ZipPreviewLimitReason = 'too_many_files' | 'too_many_entries' | 'uncompressed_too_large' | 'compression_ratio';

export interface ZipSafetyError extends Error {
  safetyReason: ZipPreviewLimitReason;
  isZipSafetyError: true;
}

function createSafetyError(message: string, safetyReason: ZipPreviewLimitReason): ZipSafetyError {
  return Object.assign(new Error(message), { isZipSafetyError: true as const, safetyReason });
}

export { isUnsafeObjectKey } from './metadata';

/**
 * Validates that a relative path within a zip archive is safe and does not attempt
 * directory traversal (Zip Slip vulnerability) or prototype pollution.
 */
export function isSafePath(path: string): boolean {
  if (!path || typeof path !== 'string') return false;
  if (path.includes('\0')) return false;

  // Normalize backslashes to forward slashes
  const normalized = path.replace(/\\/g, '/');

  // Disallow absolute paths (leading slash) and Windows drive letters (e.g. C:)
  if (normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) {
    return false;
  }

  // Check each path segment for directory traversal or prototype pollution attempts
  const segments = normalized.split('/');
  if (segments.length > 128) return false;
  for (const seg of segments) {
    if (seg === '..' || isUnsafeObjectKey(seg)) {
      return false;
    }
  }

  return true;
}

/**
 * Checks if a path represents a macOS/system metadata file or hidden dotfile
 */
export function isSystemHiddenFile(path: string): boolean {
  const normalized = path.replace(/\\/g, '/');
  return normalized.includes('__MACOSX') || (normalized.split('/').pop()?.startsWith('.') ?? false);
}

export interface ZipSafetyTracker {
  totalUncompressedBytes: number;
  fileCount: number;
}

// Both passes charge every ZIP record before filtering. Only safe directory
// markers with no payload are exempt from the separate file budget.
export function createZipSafetyFilter(tracker: ZipSafetyTracker, directoryKeys?: Set<string>) {
  const seen = new Set<string>();
  const parents = new Set<string>();
  let entries = tracker.fileCount;
  let chargedFiles = tracker.fileCount;
  let bytes = tracker.totalUncompressedBytes;
  return (file: { name: string; size?: number; originalSize?: number }) => {
    if (++entries > MAX_SAFE_ENTRY_COUNT) {
      throw createSafetyError(`Archive contains too many files or folders (limit: ${MAX_SAFE_ENTRY_COUNT} entries)`, 'too_many_entries');
    }
    const uncompressed = file.originalSize ?? file.size ?? 0;
    bytes += uncompressed;
    if (bytes > MAX_SAFE_UNCOMPRESSED_BYTES) {
      throw createSafetyError('Archive exceeds maximum uncompressed size limit (1 GB)', 'uncompressed_too_large');
    }
    const name = file.name.replace(/\\/g, '/');
    const directory = name.endsWith('/');
    const key = directory ? name.slice(0, -1) : name;
    // Accept a conventional ./ wrapper. Never index or re-emit an empty or
    // dot segment inside a subpack, even via a hidden directory marker.
    const invalid = !isSafePath(name) || !key || key.includes('__MACOSX') ||
      ((directory || /(?:^|\/)subpacks\//i.test(key)) &&
        key.replace(/^(?:\.\/)+/, '').split('/').some(s => !s || s === '.'));
    if ((!directory || invalid || uncompressed !== 0) && ++chargedFiles > MAX_SAFE_FILE_COUNT) {
      throw createSafetyError(`Archive contains too many files (exceeds limit of ${MAX_SAFE_FILE_COUNT.toLocaleString()} files)`, 'too_many_files');
    }
    if (invalid) return false;
    const size = file.size ?? 0;
    if (size > 0 && uncompressed > 50 * 1024 * 1024 && uncompressed / size > MAX_SAFE_COMPRESSION_RATIO) {
      throw createSafetyError('Suspicious compression ratio detected (possible Zip Bomb)', 'compression_ratio');
    }
    if (seen.has(name) || (!directory && parents.has(name))) {
      throw new Error('Invalid or corrupted ZIP archive: duplicate path');
    }
    // A file cannot also serve as a directory, regardless of ZIP order.
    for (let i = name.indexOf('/'); i !== -1; i = name.indexOf('/', i + 1)) {
      const parent = name.slice(0, i);
      if (seen.has(parent)) throw new Error('Invalid or corrupted ZIP archive: duplicate path');
      parents.add(parent);
    }
    seen.add(name);
    if (directory) {
      directoryKeys?.add(name);
      return false;
    }
    if (isSystemHiddenFile(key)) {
      // A marker such as .gitkeep can be the only record of a declared
      // directory. Retain its parent, never the file or its contents.
      if (/(?:^|\/)subpacks\/[^/]+\//i.test(name)) {
        directoryKeys?.add(name.slice(0, name.lastIndexOf('/') + 1));
      }
      return false;
    }
    tracker.fileCount++;
    tracker.totalUncompressedBytes += uncompressed;
    return true;
  };
}

export interface ZipLoad {
  entryCount: number;
  expandedSizeBytes: number;
  archiveSizeBytes: number;
}

export function isLargePack(load: ZipLoad): boolean {
  return load.entryCount >= LARGE_PACK_ENTRIES ||
    load.expandedSizeBytes >= LARGE_PACK_BYTES || load.archiveSizeBytes >= LARGE_PACK_BYTES;
}

export interface ZipPreviewMetadata extends PackIndex, ZipLoad {
  directoryKeys: string[];
  iconBytes: Uint8Array | null;
}

/**
 * Inspects a ZIP archive for preview metadata (file list, pack.mcmeta, manifest.json, pack icon)
 * without retaining the underlying ArrayBuffer or decompressing unrelated assets.
 */
export function inspectZipPreview(buffer: ArrayBuffer): ZipPreviewMetadata {
  const u8 = new Uint8Array(buffer);
  const fileKeys: string[] = [];
  let entryCount = 0;
  let expandedSizeBytes = 0;
  const directoryKeys = new Set<string>();
  const accept = createZipSafetyFilter({ fileCount: 0, totalUncompressedBytes: 0 }, directoryKeys);
  type Candidate = { raw: string; norm: string };
  const mcmetaCandidates: Candidate[] = [];
  const manifestCandidates: Candidate[] = [];
  const iconCandidates: Candidate[] = [];
  unzipSync(u8, {
    filter: (file) => {
      entryCount++;
      expandedSizeBytes += file.originalSize;
      if (!accept(file)) return false;
      const normName = file.name.replace(/\\/g, '/');
      const uncompressed = file.originalSize ?? 0;
      fileKeys.push(normName);

      const base = normName.split('/').pop() || '';
      if (base === 'pack.mcmeta' && uncompressed <= MAX_PACK_METADATA_BYTES) {
        mcmetaCandidates.push({ raw: file.name, norm: normName });
      } else if (base === 'manifest.json' && uncompressed <= MAX_PACK_METADATA_BYTES) {
        manifestCandidates.push({ raw: file.name, norm: normName });
      } else if ((base === 'pack.png' || base === 'pack_icon.png') && uncompressed <= 10 * 1024 * 1024) {
        iconCandidates.push({ raw: file.name, norm: normName });
      }
      return false;
    },
  });

  const extractSingle = (target: Candidate | null): Uint8Array | null => {
    if (!target) return null;
    try {
      const out = unzipSync(u8, { filter: (f) => f.name === target.raw });
      return out[target.raw] ? new Uint8Array(out[target.raw]) : null;
    } catch {
      return null;
    }
  };

  const root = packRoot(fileKeys);
  const bestMcmeta = mcmetaCandidates.find(c => c.norm === root + 'pack.mcmeta') ?? null;
  const bestManifest = manifestCandidates.find(c => c.norm === root + 'manifest.json') ?? null;
  // A nested pack.png may be a regular item or ignored overlay metadata.
  const bestIcon = iconCandidates.find(c => c.norm === root + 'pack.png') ??
    iconCandidates.find(c => c.norm === root + 'pack_icon.png') ?? null;

  let mcmetaBytes: Uint8Array | null = null;
  let manifestBytes: Uint8Array | null = null;
  let iconBytes: Uint8Array | null = null;

  const targetRawSet = new Set<string>();
  if (bestMcmeta) targetRawSet.add(bestMcmeta.raw);
  if (bestManifest) targetRawSet.add(bestManifest.raw);
  if (bestIcon) targetRawSet.add(bestIcon.raw);

  if (targetRawSet.size > 0) {
    try {
      const combined = unzipSync(u8, { filter: (f) => targetRawSet.has(f.name) });
      mcmetaBytes = bestMcmeta && combined[bestMcmeta.raw] ? new Uint8Array(combined[bestMcmeta.raw]) : null;
      manifestBytes = bestManifest && combined[bestManifest.raw] ? new Uint8Array(combined[bestManifest.raw]) : null;
      iconBytes = bestIcon && combined[bestIcon.raw] ? new Uint8Array(combined[bestIcon.raw]) : null;
    } catch {
      mcmetaBytes = extractSingle(bestMcmeta);
      manifestBytes = extractSingle(bestManifest);
      iconBytes = extractSingle(bestIcon);
    }
  }

  const packMcmetaText = mcmetaBytes ? strFromU8(mcmetaBytes) : null;
  const manifestText = manifestBytes ? strFromU8(manifestBytes) : null;

  return {
    root, fileKeys, directoryKeys: [...directoryKeys], packMcmetaText, manifestText, iconBytes,
    entryCount, expandedSizeBytes, archiveSizeBytes: buffer.byteLength,
  };
}
