/**
 * Security, sanitization, and DoS protection utilities for resource pack processing
 */

import { unzipSync, strFromU8 } from 'fflate';
import { MAX_PACK_METADATA_BYTES, packRoot, type PackIndex } from './pack-input';

export const MAX_SAFE_FILE_COUNT = 25000;
export const MAX_SAFE_UNCOMPRESSED_BYTES = 1024 * 1024 * 1024; // 1 GB safe limit to avoid tab OOM
export const MAX_SAFE_COMPRESSION_RATIO = 100; // e.g. 50MB compressing to <500KB is suspicious
export const LARGE_FILE_WARN_THRESHOLD_BYTES = 350 * 1024 * 1024; // 350 MB threshold to alert user
export const MAX_PRELOAD_BUFFER_BYTES = 100 * 1024 * 1024; // 100 MB cap for preloading input buffer

export interface ZipSafetyError extends Error {
  isZipSafetyError: true;
}

function createSafetyError(message: string): ZipSafetyError {
  const err = new Error(message) as ZipSafetyError;
  err.isZipSafetyError = true;
  return err;
}

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isUnsafeObjectKey(key: string): boolean {
  return UNSAFE_OBJECT_KEYS.has(key);
}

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
    if (seg === '..' || UNSAFE_OBJECT_KEYS.has(seg)) {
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

/**
 * Creates an extraction filter for fflate.unzipSync that skips unwanted files
 * without decompressing them and enforces limits against Zip Bombs / memory exhaustion.
 */
function checkEntry(seen: Set<string>, name: string, size: number, uncompressed: number) {
  if (seen.has(name)) throw new Error('Invalid or corrupted ZIP archive: duplicate path');
  seen.add(name);
  if (size > 0 && uncompressed > 50 * 1024 * 1024 && uncompressed / size > MAX_SAFE_COMPRESSION_RATIO) {
    throw createSafetyError('Suspicious compression ratio detected (possible Zip Bomb)');
  }
}

export function createZipSafetyFilter(tracker: ZipSafetyTracker) {
  const seen = new Set<string>();
  return (file: { name: string; size?: number; originalSize?: number }) => {
    // Skip directories and system hidden files before decompression
    if (file.name.endsWith('/') || isSystemHiddenFile(file.name)) {
      return false;
    }

    // Skip unsafe paths
    if (!isSafePath(file.name)) {
      return false;
    }

    tracker.fileCount++;
    if (tracker.fileCount > MAX_SAFE_FILE_COUNT) {
      throw createSafetyError(`Archive contains too many files (exceeds limit of ${MAX_SAFE_FILE_COUNT.toLocaleString()} files)`);
    }

    const uncompressed = file.originalSize ?? file.size ?? 0;
    tracker.totalUncompressedBytes += uncompressed;

    if (tracker.totalUncompressedBytes > MAX_SAFE_UNCOMPRESSED_BYTES) {
      throw createSafetyError(`Archive exceeds maximum uncompressed size limit (${(MAX_SAFE_UNCOMPRESSED_BYTES / (1024 * 1024 * 1024)).toFixed(0)} GB)`);
    }

    checkEntry(seen, file.name.replace(/\\/g, '/'), file.size ?? 0, uncompressed);

    return true;
  };
}

export interface ZipPreviewMetadata extends PackIndex {
  iconBytes: Uint8Array | null;
}

export type ZipPreviewLimitReason = 'too_many_files' | 'uncompressed_too_large';

export interface ZipPreviewLimitError extends Error {
  safetyReason: ZipPreviewLimitReason;
}

function createPreviewLimitError(safetyReason: ZipPreviewLimitReason): ZipPreviewLimitError {
  const err = new Error(safetyReason) as ZipPreviewLimitError;
  err.safetyReason = safetyReason;
  return err;
}

/**
 * Inspects a ZIP archive for preview metadata (file list, pack.mcmeta, manifest.json, pack icon)
 * without retaining the underlying ArrayBuffer or decompressing unrelated assets.
 */
export function inspectZipPreview(buffer: ArrayBuffer): ZipPreviewMetadata {
  const u8 = new Uint8Array(buffer);
  const fileKeys: string[] = [];
  let fileCount = 0;
  let totalUncompressed = 0;
  type Candidate = { raw: string; norm: string };
  const mcmetaCandidates: Candidate[] = [];
  const manifestCandidates: Candidate[] = [];
  const iconCandidates: Candidate[] = [];
  const seen = new Set<string>();

  unzipSync(u8, {
    filter: (file) => {
      const normName = file.name.replace(/\\/g, '/');
      if (normName.endsWith('/')) return false;
      fileCount++;
      if (fileCount > MAX_SAFE_FILE_COUNT) {
        throw createPreviewLimitError('too_many_files');
      }
      const uncompressed = file.originalSize ?? 0;
      if (uncompressed > 0) {
        totalUncompressed += uncompressed;
        if (totalUncompressed > MAX_SAFE_UNCOMPRESSED_BYTES) {
          throw createPreviewLimitError('uncompressed_too_large');
        }
      }
      if (!isSafePath(normName) || isSystemHiddenFile(normName)) return false;
      checkEntry(seen, normName, file.size ?? 0, uncompressed);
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

  return { root, fileKeys, packMcmetaText, manifestText, iconBytes };
}
