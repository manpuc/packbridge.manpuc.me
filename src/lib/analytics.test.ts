import { describe, expect, it } from 'vitest';
import { analyzeReportSafety, getZeroConversionMetricsForAnalytics, getZeroConversionReasonForAnalytics, sanitizeErrorMessage } from './analytics';

describe('getZeroConversionReasonForAnalytics', () => {
  it.each(['UNSUPPORTED_TARGET', 'FORMAT_OR_DECODE_FAILED', 'NO_CONVERTIBLE_ASSETS', 'MIXED_OR_UNKNOWN'])(
    'allows the fixed category %s',
    (reason) => expect(getZeroConversionReasonForAnalytics(reason)).toBe(reason),
  );

  it.each([undefined, 'assets/private/textures/secret.png', { filename: 'private.zip' }])(
    'uses the fallback for a missing or invalid reason',
    (reason) => expect(getZeroConversionReasonForAnalytics(reason)).toBe('MIXED_OR_UNKNOWN'),
  );
});

describe('getZeroConversionMetricsForAnalytics', () => {
  it('passes through counts and a positive pack_format', () => {
    expect(getZeroConversionMetricsForAnalytics({
      totalFiles: 12, convertibleCandidateCount: 3, detectedPackFormat: 97,
    })).toEqual({ input_file_count: 12, convertible_candidate_count: 3, detected_pack_format: 97 });
  });

  it('drops missing, negative, fractional, and non-numeric values', () => {
    expect(getZeroConversionMetricsForAnalytics({
      totalFiles: -1, convertibleCandidateCount: 1.5, detectedPackFormat: 'secret.png',
    })).toEqual({ input_file_count: undefined, convertible_candidate_count: undefined, detected_pack_format: undefined });
    expect(getZeroConversionMetricsForAnalytics({ detectedPackFormat: 0 }).detected_pack_format).toBeUndefined();
    expect(getZeroConversionMetricsForAnalytics({ detectedPackFormat: null }).detected_pack_format).toBeUndefined();
  });
});

describe('sanitizeErrorMessage', () => {
  it('masks exact sensitiveFileName, quoted filenames with spaces, Unicode paths, and Unicode filenames', () => {
    expect(
      sanitizeErrorMessage(
        new Error('Failed to parse My Custom Pack (v2).zip: corrupt header'),
        'My Custom Pack (v2).zip'
      )
    ).toBe('Failed to parse [file]: corrupt header');

    expect(
      sanitizeErrorMessage(new Error('Could not read "My Secret Pack.mcpack" in worker'))
    ).toBe('Could not read "[file]" in worker');

    expect(
      sanitizeErrorMessage(new Error('Failed at 日本語フォルダ/石.png and 秘密パック.zip'))
    ).toBe('Failed at [path] and [file]');
  });

  it('masks URLs, emails, POSIX paths, and Windows paths with or without quotes', () => {
    expect(
      sanitizeErrorMessage(
        new Error(
          'Error from https://example.com/a.wasm by user@example.com at "C:\\Users\\Alice Smith\\pack.zip" and C:\\Temp\\foo.png and /Users/alice/pack.mcpack'
        )
      )
    ).toBe('Error from [url] by [email] at "[path]" and [path] and [path]');
  });

  it('strips multiline stack traces, limits length to 200 chars, and preserves technical identifiers', () => {
    const err = new RangeError('offset is out of bounds in 1.21.4 via URL.createObjectURL\n    at Worker.onmessage (/Users/dev/worker.js:10:5)');
    const out = sanitizeErrorMessage(err);
    expect(out).toBe('RangeError: offset is out of bounds in 1.21.4 via URL.createObjectURL');
    expect(out).not.toContain('onmessage');

    const longMsg = `Error: ${'x'.repeat(260)}`;
    expect(sanitizeErrorMessage(longMsg).length).toBe(200);
  });
});

describe('analyzeReportSafety', () => {
  it('detects animation .png.mcmeta and flipbook_textures.json without false positives on pack.mcmeta or GUI/misc/villager', () => {
    expect(analyzeReportSafety({
      totalFiles: 2, convertedCount: 2, skippedCount: 0, errorCount: 0,
      details: [
        { filename: 'pack.mcmeta', status: 'converted', outputPath: 'manifest.json' },
        { filename: 'assets/minecraft/textures/block/stone.png', status: 'converted' },
      ],
    }).hasAnimations).toBe(false);

    expect(analyzeReportSafety({
      totalFiles: 3, convertedCount: 3, skippedCount: 0, errorCount: 0,
      details: [
        { filename: 'assets/minecraft/textures/gui/sprites/widget/button.png.mcmeta', status: 'converted' },
        { filename: 'assets/minecraft/textures/misc/pumpkinblur.png.mcmeta', status: 'converted' },
        { filename: 'assets/minecraft/textures/entity/villager/type/plains.png.mcmeta', status: 'converted' },
      ],
    }).hasAnimations).toBe(false);

    expect(analyzeReportSafety({
      totalFiles: 1, convertedCount: 1, skippedCount: 0, errorCount: 0,
      details: [{ filename: 'assets/minecraft/textures/block/lava_still.png.mcmeta', status: 'converted' }],
    }).hasAnimations).toBe(true);

    expect(analyzeReportSafety({
      totalFiles: 1, convertedCount: 1, skippedCount: 0, errorCount: 0,
      details: [{ filename: 'textures/flipbook_textures.json', status: 'converted' }],
    }).hasAnimations).toBe(true);

    expect(analyzeReportSafety({
      totalFiles: 1, convertedCount: 1, skippedCount: 0, errorCount: 0,
      details: [{
        filename: 'assets/minecraft/textures/block/water_still.png',
        status: 'converted',
        outputPath: 'assets/minecraft/textures/block/water_still.png.mcmeta',
      }],
    }).hasAnimations).toBe(true);
  });
});
