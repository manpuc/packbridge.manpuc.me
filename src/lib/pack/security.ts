/**
 * Security, sanitization, and DoS protection utilities for resource pack processing
 */

import { unzipSync, strFromU8 } from 'fflate';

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
  return path.includes('__MACOSX') || (path.split('/').pop()?.startsWith('.') ?? false);
}

export interface ZipSafetyTracker {
  totalUncompressedBytes: number;
  fileCount: number;
}

/**
 * Creates an extraction filter for fflate.unzipSync that skips unwanted files
 * without decompressing them and enforces limits against Zip Bombs / memory exhaustion.
 */
export function createZipSafetyFilter(tracker: ZipSafetyTracker) {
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

    // Protect against classic zip bombs with astronomical compression ratios
    const compressed = file.size ?? 0;
    if (compressed > 0 && uncompressed > 50 * 1024 * 1024 && uncompressed / compressed > MAX_SAFE_COMPRESSION_RATIO) {
      throw createSafetyError('Suspicious compression ratio detected (possible Zip Bomb)');
    }

    return true;
  };
}

export interface ZipPreviewMetadata {
  fileKeys: string[];
  packMcmetaText: string | null;
  manifestText: string | null;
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
  let totalUncompressed = 0;
  const mcmetaCandidates: string[] = [];
  const manifestCandidates: string[] = [];
  const iconCandidates: string[] = [];

  const extracted = unzipSync(u8, {
    filter: (file) => {
      if (file.name.endsWith('/')) return false;
      fileKeys.push(file.name);
      if (fileKeys.length > MAX_SAFE_FILE_COUNT) {
        throw createPreviewLimitError('too_many_files');
      }
      const uncompressed = file.originalSize ?? 0;
      if (uncompressed > 0) {
        totalUncompressed += uncompressed;
        if (totalUncompressed > MAX_SAFE_UNCOMPRESSED_BYTES) {
          throw createPreviewLimitError('uncompressed_too_large');
        }
      }
      if (isSystemHiddenFile(file.name)) return false;

      const base = file.name.split('/').pop() || '';
      if (base === 'pack.mcmeta' && uncompressed <= 2 * 1024 * 1024) {
        mcmetaCandidates.push(file.name);
        return true;
      }
      if (base === 'manifest.json' && uncompressed <= 2 * 1024 * 1024) {
        manifestCandidates.push(file.name);
        return true;
      }
      if ((base === 'pack.png' || base === 'pack_icon.png') && uncompressed <= 10 * 1024 * 1024) {
        iconCandidates.push(file.name);
        return false;
      }
      return false;
    },
  });

  const pickShallowest = (paths: string[]): string | null => {
    if (paths.length === 0) return null;
    return [...paths].sort((a, b) => a.split('/').length - b.split('/').length)[0];
  };

  const bestMcmeta = pickShallowest(mcmetaCandidates);
  const bestManifest = pickShallowest(manifestCandidates);
  const packMcmetaText = bestMcmeta && extracted[bestMcmeta] ? strFromU8(extracted[bestMcmeta]) : null;
  const manifestText = bestManifest && extracted[bestManifest] ? strFromU8(extracted[bestManifest]) : null;

  let bestIconPath: string | null = null;
  if (iconCandidates.includes('pack.png')) {
    bestIconPath = 'pack.png';
  } else if (iconCandidates.includes('pack_icon.png')) {
    bestIconPath = 'pack_icon.png';
  } else if (iconCandidates.length > 0) {
    bestIconPath = pickShallowest(iconCandidates);
  }

  let iconBytes: Uint8Array | null = null;
  if (bestIconPath) {
    try {
      const iconOut = unzipSync(u8, { filter: (f) => f.name === bestIconPath });
      if (iconOut[bestIconPath]) {
        iconBytes = new Uint8Array(iconOut[bestIconPath]);
      }
    } catch {
      // Corrupt icon should not reject a valid pack
    }
  }

  return { fileKeys, packMcmetaText, manifestText, iconBytes };
}
