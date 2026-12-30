import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import {
  MAX_SAFE_FILE_COUNT,
  MAX_SAFE_ENTRY_COUNT,
  MAX_SAFE_UNCOMPRESSED_BYTES,
  createZipSafetyFilter,
  inspectZipPreview,
  isLargePack,
  isSafePath,
  isSystemHiddenFile,
  isUnsafeObjectKey,
} from './security';

function toArrayBuffer(u8: Uint8Array): ArrayBuffer {
  return u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;
}

describe('security utilities', () => {
  it('detects unsafe prototype-pollution object keys', () => {
    expect(isUnsafeObjectKey('__proto__')).toBe(true);
    expect(isUnsafeObjectKey('constructor')).toBe(true);
    expect(isUnsafeObjectKey('prototype')).toBe(true);

    expect(isUnsafeObjectKey('stone')).toBe(false);
    expect(isUnsafeObjectKey('toString')).toBe(false);
    expect(isUnsafeObjectKey('valueOf')).toBe(false);
  });

  it('validates safe relative archive paths and rejects traversal/control inputs', () => {
    expect(isSafePath('')).toBe(false);
    expect(isSafePath('a/'.repeat(127) + 'name')).toBe(true);
    expect(isSafePath('a/'.repeat(128) + 'name')).toBe(false);
    expect(isSafePath('assets/stone\0.png')).toBe(false);
    expect(isSafePath('/etc/passwd')).toBe(false);
    expect(isSafePath('\\Windows\\System32\\cmd.exe')).toBe(false);
    expect(isSafePath('C:/textures/stone.png')).toBe(false);
    expect(isSafePath('d:\\textures\\stone.png')).toBe(false);
    expect(isSafePath('../evil.png')).toBe(false);
    expect(isSafePath('assets/../evil.png')).toBe(false);
    expect(isSafePath('assets\\..\\evil.png')).toBe(false);
    expect(isSafePath('__proto__/pollute.json')).toBe(false);
    expect(isSafePath('assets/constructor/a.png')).toBe(false);
    expect(isSafePath('assets/prototype/a.png')).toBe(false);

    expect(isSafePath('pack.mcmeta')).toBe(true);
    expect(isSafePath('assets/minecraft/textures/block/oak..wood.png')).toBe(true);
    expect(isSafePath('textures\\blocks\\stone.png')).toBe(true);
  });

  it('identifies macOS metadata and hidden dotfiles', () => {
    expect(isSystemHiddenFile('__MACOSX/pack.mcmeta')).toBe(true);
    expect(isSystemHiddenFile('sub/__MACOSX/._stone.png')).toBe(true);
    expect(isSystemHiddenFile('.DS_Store')).toBe(true);
    expect(isSystemHiddenFile('assets/minecraft/.gitkeep')).toBe(true);
    expect(isSystemHiddenFile('assets\\minecraft\\.DS_Store')).toBe(true);

    expect(isSystemHiddenFile('pack.mcmeta')).toBe(false);
    expect(isSystemHiddenFile('assets/minecraft/textures/block/stone.png')).toBe(false);
  });

  it('createZipSafetyFilter skips ignored paths and enforces file count, size, and ratio limits', () => {
    const tracker = { totalUncompressedBytes: 0, fileCount: 0 };
    const filter = createZipSafetyFilter(tracker);

    expect(filter({ name: 'assets/minecraft/', originalSize: 0, size: 0 })).toBe(false);
    expect(filter({ name: '__MACOSX/._pack.mcmeta', originalSize: 1024, size: 512 })).toBe(false);
    expect(filter({ name: 'textures/.DS_Store', originalSize: 1024, size: 512 })).toBe(false);
    expect(filter({ name: '../escape.png', originalSize: 1024, size: 512 })).toBe(false);
    expect(filter({ name: 'assets/__proto__/x.json', originalSize: 1024, size: 512 })).toBe(false);
    expect(tracker).toEqual({ totalUncompressedBytes: 0, fileCount: 0 });

    // Exact 100x compression ratio above 50 MiB passes
    const boundarySize = 51 * 1024 * 1024;
    expect(filter({ name: 'textures/big.tga', originalSize: boundarySize, size: boundarySize / 100 })).toBe(true);

    // Above 100x ratio with > 50 MiB throws ZipSafetyError
    let ratioErr: unknown;
    try {
      filter({ name: 'textures/bomb.tga', originalSize: 60 * 1024 * 1024, size: 500 * 1024 });
    } catch (err) {
      ratioErr = err;
    }
    expect((ratioErr as { isZipSafetyError?: boolean })?.isZipSafetyError).toBe(true);

    // Exceeding MAX_SAFE_FILE_COUNT throws ZipSafetyError
    const countFilter = createZipSafetyFilter({ totalUncompressedBytes: 0, fileCount: MAX_SAFE_FILE_COUNT });
    let countErr: unknown;
    try {
      countFilter({ name: 'assets/minecraft/textures/block/stone.png', originalSize: 100, size: 80 });
    } catch (err) {
      countErr = err;
    }
    expect((countErr as { isZipSafetyError?: boolean })?.isZipSafetyError).toBe(true);

    // Exceeding MAX_SAFE_UNCOMPRESSED_BYTES throws ZipSafetyError
    const sizeFilter = createZipSafetyFilter({
      totalUncompressedBytes: MAX_SAFE_UNCOMPRESSED_BYTES - 10,
      fileCount: 0,
    });
    let sizeErr: unknown;
    try {
      sizeFilter({ name: 'assets/minecraft/textures/block/stone.png', originalSize: 11, size: 11 });
    } catch (err) {
      sizeErr = err;
    }
    expect((sizeErr as { isZipSafetyError?: boolean })?.isZipSafetyError).toBe(true);
  });

  it('inspectZipPreview prioritizes root icons, skips oversized metadata text, and handles empty zips', () => {
    const emptyPreview = inspectZipPreview(toArrayBuffer(zipSync({})));
    expect(emptyPreview).toMatchObject({
      root: '', fileKeys: [], directoryKeys: [], entryCount: 0, expandedSizeBytes: 0,
      packMcmetaText: null,
      manifestText: null,
      iconBytes: null,
    });

    const dirOnlyPreview = inspectZipPreview(toArrayBuffer(zipSync({ 'assets/': new Uint8Array(0) })));
    expect(dirOnlyPreview).toMatchObject({
      root: '', fileKeys: [], directoryKeys: ['assets/'], entryCount: 1, expandedSizeBytes: 0,
      packMcmetaText: null,
      manifestText: null,
      iconBytes: null,
    });

    // Only a root icon belongs in the preview. A wrapper is part of the root.
    const wrapped = zipSync({
      'wrap/pack.mcmeta': strToU8('{"pack":{"pack_format":4}}'),
      'wrap/pack.png': new Uint8Array([4]),
      'wrap/assets/minecraft/textures/item/pack.png': new Uint8Array([5]),
    });
    expect(inspectZipPreview(toArrayBuffer(wrapped)).iconBytes).toEqual(new Uint8Array([4]));
    const zipWithBothIcons = zipSync({
      'nested/pack.png': new Uint8Array([1]),
      'pack_icon.png': new Uint8Array([2]),
      'pack.png': new Uint8Array([3]),
    });
    expect(inspectZipPreview(toArrayBuffer(zipWithBothIcons)).iconBytes).toEqual(new Uint8Array([3]));

    const zipWithBedrockIcon = zipSync({
      'nested/pack.png': new Uint8Array([1]),
      'pack_icon.png': new Uint8Array([2]),
    });
    expect(inspectZipPreview(toArrayBuffer(zipWithBedrockIcon)).iconBytes).toEqual(new Uint8Array([2]));

    // Metadata exceeding 2 MiB is listed in fileKeys but not decompressed
    const oversizedText = strToU8('{' + ' '.repeat(2 * 1024 * 1024 + 10) + '}');
    const oversizedMetaZip = zipSync({
      'pack.mcmeta': oversizedText,
      'manifest.json': oversizedText,
    });
    const oversizedPreview = inspectZipPreview(toArrayBuffer(oversizedMetaZip));
    expect(oversizedPreview.fileKeys).toEqual(['pack.mcmeta', 'manifest.json']);
    expect(oversizedPreview.packMcmetaText).toBeNull();
    expect(oversizedPreview.manifestText).toBeNull();
  });
  it('checks directory names, duplicates, conflicts and total entries without extracting folders', () => {
    const folders = new Set<string>();
    const tracker = { fileCount: 0, totalUncompressedBytes: 0 };
    const filter = createZipSafetyFilter(tracker, folders);
    expect(filter({ name: 'subpacks\\empty\\' })).toBe(false);
    expect(filter({ name: 'subpacks/no/../' })).toBe(false);
    expect(filter({ name: 'subpacks/__proto__/' })).toBe(false);
    expect([...folders]).toEqual(['subpacks/empty/']);
    expect(tracker.fileCount).toBe(0);
    expect(() => filter({ name: 'subpacks/empty/' })).toThrow(/duplicate path/);
    for (const child of ['subpacks/empty/', 'subpacks/empty/file']) {
      for (const pair of [[child, 'subpacks/empty'], ['subpacks/empty', child]]) {
        const input = zipSync(Object.fromEntries(pair.map(name => [name, new Uint8Array()])));
        expect(() => inspectZipPreview(toArrayBuffer(input))).toThrow(/duplicate path/);
      }
    }
  });

  it('charges every record to the scan limit but only discounts safe empty directory records from the file limit', () => {
    for (const directoriesFirst of [true, false]) {
      const tracker = { fileCount: 24999, totalUncompressedBytes: 0 };
      const accept = createZipSafetyFilter(tracker);
      const folders = () => {
        for (let i = 0; i < 5000; i++) accept({ name: `./subpacks/empty${i}\\`, originalSize: 0, size: 2 });
      };
      if (directoriesFirst) folders();
      expect(accept({ name: 'manifest.json', originalSize: 23 })).toBe(true);
      if (!directoriesFirst) folders();
      expect(tracker.fileCount).toBe(25000);
      expect(() => accept({ name: 'one-more/', originalSize: 0 })).toThrowError(
        expect.objectContaining({ safetyReason: 'too_many_entries' }),
      );
    }
    expect([MAX_SAFE_ENTRY_COUNT, MAX_SAFE_FILE_COUNT]).toEqual([30000, 25000]);
  });

  it.each([
    'pack.mcmeta', 'subpacks/unselected/readme', '.hidden', '__MACOSX/a/', 'a/../x/',
    'a//b/', 'subpacks/hi/./', '__proto__/', 'dir-with-payload/', 'd/'.repeat(128),
  ])('does not exempt %s from the file budget', name => {
    const accept = createZipSafetyFilter({ fileCount: 25000, totalUncompressedBytes: 0 });
    expect(() => accept({ name, originalSize: name === 'dir-with-payload/' ? 1 : 0 })).toThrowError(
      expect.objectContaining({ safetyReason: 'too_many_files' }),
    );
  });

  it('separates archive totals from retained files, including filtered bytes in the absolute limit', () => {
    const data = zipSync({
      'pack.mcmeta': strToU8('{}'), 'subpacks/empty/': new Uint8Array(),
      '.hidden': new Uint8Array(8), '../skipped': new Uint8Array(16),
    });
    expect(inspectZipPreview(toArrayBuffer(data))).toMatchObject({
      entryCount: 4, expandedSizeBytes: 26, archiveSizeBytes: data.byteLength, directoryKeys: ['subpacks/empty/'], fileKeys: ['pack.mcmeta'],
    });
    const filter = createZipSafetyFilter({ fileCount: 0, totalUncompressedBytes: MAX_SAFE_UNCOMPRESSED_BYTES - 1 });
    expect(filter({ name: '.hidden', originalSize: 1 })).toBe(false);
    expect(() => filter({ name: 'last', originalSize: 1 })).toThrow(/uncompressed/);
  });

  it('advises on scan or size pressure without changing the rejection thresholds', () => {
    const small = { entryCount: 19999, expandedSizeBytes: 64 * 1024 ** 2 - 1, archiveSizeBytes: 64 * 1024 ** 2 - 1 };
    expect(isLargePack(small)).toBe(false);
    for (const key of Object.keys(small) as (keyof typeof small)[]) {
      expect(isLargePack({ ...small, [key]: small[key] + 1 })).toBe(true);
    }
  });
});
