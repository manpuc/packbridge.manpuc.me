import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  analyzeReportSafety,
  categorizeError,
  getConversionErrorMessageForAnalytics,
  getErrorNameForAnalytics,
  getErrorSiteForAnalytics,
  isAnalyticsErrorName,
  isAnalyticsErrorSite,
  getWorkerAttemptForAnalytics,
  getWorkerCrashReasonForAnalytics,
  getWorkerErrorFileForAnalytics,
  getWorkerFileForAnalytics,
  getWorkerRecoveryForAnalytics,
  getWorkerRetryForAnalytics,
  getZeroConversionMetricsForAnalytics,
  getZeroConversionReasonForAnalytics,
  sanitizeErrorMessage,
  trackEvent,
} from './analytics';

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

describe('getWorkerCrashReasonForAnalytics', () => {
  it.each(['WORKER_STARTUP_FAILED', 'WORKER_RUNTIME_ERROR', 'WORKER_MESSAGE_ERROR'])(
    'allows the fixed category %s',
    (reason) => expect(getWorkerCrashReasonForAnalytics(reason)).toBe(reason),
  );

  it.each([undefined, 'Uncaught TypeError: secret.zip', '/Users/alice/pack.mcpack', { message: 'private' }])(
    'returns undefined for missing or arbitrary values without falling back to WORKER_RUNTIME_ERROR',
    (reason) => {
      expect(getWorkerCrashReasonForAnalytics(reason)).toBeUndefined();
    },
  );
});

describe('getWorkerFileForAnalytics', () => {
  it.each([
    'converter.worker.js',
    'converter.worker.ts',
    'converter.worker-Rsf6sF7C.js',
    'converter.worker-abc_123.mjs',
  ])('allows allowlisted worker identifier %s', (value) => {
    expect(getWorkerFileForAnalytics(value)).toBe(value);
  });

  it.each([
    undefined,
    'secret.zip',
    'user_alice_pack.js',
    '/_astro/converter.worker-Rsf6sF7C.js',
    'https://example.com/converter.worker-Rsf6sF7C.js',
    'alice@example.com',
    'converter.worker-' + 'a'.repeat(40) + '.js',
    { file: 'converter.worker.js' },
  ])('rejects non-allowlisted value %o', (value) => {
    expect(getWorkerFileForAnalytics(value)).toBeUndefined();
  });
});

describe('getWorkerErrorFileForAnalytics', () => {
  it.each(['worker_script', 'app_asset', 'other_script'])(
    'allows fixed category %s',
    (value) => expect(getWorkerErrorFileForAnalytics(value)).toBe(value),
  );

  it.each([undefined, 'worker.js', '/Users/alice/secret.js', 'https://example.com/a.js', 'alice@example.com'])(
    'rejects arbitrary filename or path %o',
    (value) => expect(getWorkerErrorFileForAnalytics(value)).toBeUndefined(),
  );
});

describe('getWorkerAttemptForAnalytics', () => {
  it('allows only 1 or 2', () => {
    expect(getWorkerAttemptForAnalytics(1)).toBe(1);
    expect(getWorkerAttemptForAnalytics(2)).toBe(2);
    expect(getWorkerAttemptForAnalytics(0)).toBeUndefined();
    expect(getWorkerAttemptForAnalytics(3)).toBeUndefined();
    expect(getWorkerAttemptForAnalytics('1')).toBeUndefined();
    expect(getWorkerAttemptForAnalytics(undefined)).toBeUndefined();
  });
});

describe('getWorkerRetryForAnalytics', () => {
  it('allows only WORKER_RETRY_STARTED', () => {
    expect(getWorkerRetryForAnalytics('WORKER_RETRY_STARTED')).toBe('WORKER_RETRY_STARTED');
    expect(getWorkerRetryForAnalytics('other')).toBeUndefined();
    expect(getWorkerRetryForAnalytics(undefined)).toBeUndefined();
    expect(getWorkerRetryForAnalytics({ status: 'ok' })).toBeUndefined();
  });
});

describe('getWorkerRecoveryForAnalytics', () => {
  it('allows only WORKER_RETRY_RECOVERED', () => {
    expect(getWorkerRecoveryForAnalytics('WORKER_RETRY_RECOVERED')).toBe('WORKER_RETRY_RECOVERED');
    expect(getWorkerRecoveryForAnalytics('other')).toBeUndefined();
    expect(getWorkerRecoveryForAnalytics(undefined)).toBeUndefined();
    expect(getWorkerRecoveryForAnalytics({ status: 'ok' })).toBeUndefined();
  });
});

describe('getConversionErrorMessageForAnalytics', () => {
  it.each(['WORKER_STARTUP_FAILED', 'WORKER_RUNTIME_ERROR', 'WORKER_MESSAGE_ERROR'] as const)(
    'returns only fixed code %s when workerDiagnostics carries a valid reason, never raw or masked message text',
    (reason) => {
      const err = Object.assign(
        new Error('Crash loading My Private Pack.zip at /Users/alice/secret.zip from https://example.com by alice@example.com'),
        {
          workerDiagnostics: {
            worker_crash_reason: reason,
            worker_file: 'converter.worker-abc.js',
            worker_phase: reason === 'WORKER_STARTUP_FAILED' ? 'startup' : 'converting',
          },
        }
      );
      expect(getConversionErrorMessageForAnalytics(err)).toBe(reason);
    }
  );

  it('returns fixed worker_crash_reason even when categorizeError prioritizes OUT_OF_MEMORY or FFMPEG_ERROR', () => {
    const oomErr = Object.assign(
      new Error('Out of memory processing My Secret Pack.zip'),
      { workerDiagnostics: { worker_crash_reason: 'WORKER_RUNTIME_ERROR' } }
    );
    expect(categorizeError(oomErr)).toBe('OUT_OF_MEMORY');
    expect(getConversionErrorMessageForAnalytics(oomErr)).toBe('WORKER_RUNTIME_ERROR');

    const ffmpegErr = Object.assign(
      new Error('ffmpeg failed on /Users/alice/audio.ogg'),
      { workerDiagnostics: { worker_crash_reason: 'WORKER_RUNTIME_ERROR' } }
    );
    expect(categorizeError(ffmpegErr)).toBe('FFMPEG_ERROR');
    expect(getConversionErrorMessageForAnalytics(ffmpegErr)).toBe('WORKER_RUNTIME_ERROR');
  });

  it('returns WORKER_ERROR when workerDiagnostics is present with an invalid reason', () => {
    const err = Object.assign(
      new Error('Unexpected failure on alice@example.com /Users/alice/pack.zip'),
      { workerDiagnostics: { worker_crash_reason: 'secret.zip' } }
    );
    expect(getConversionErrorMessageForAnalytics(err)).toBe('WORKER_ERROR');
  });

  it('uses only fixed categories when non-worker exceptions contain private details', () => {
    const error = new Error('Secret Person, alice@example.test at C:/private/logs');
    expect(getConversionErrorMessageForAnalytics(error)).toBe('UNKNOWN');
    expect(getConversionErrorMessageForAnalytics(new Error('Invalid or corrupted ZIP archive: private name'))).toBe('INVALID_ARCHIVE');
  });
});

describe('categorizeError', () => {
  it('separates late resource validation from ZIP parsing and worker crashes', () => {
    for (const code of ['INVALID_PACK', 'INVALID_PACK_EDITION', 'INVALID_PACK_MULTIPLE', 'UNSUPPORTED_PACK_VERSION']) {
      expect(categorizeError(new Error(code))).toBe('INVALID_PACK');
      expect(getConversionErrorMessageForAnalytics(new Error(code))).toBe(code);
    }
    expect(categorizeError(new Error('Invalid or corrupted ZIP archive'))).toBe('INVALID_ARCHIVE');
  });
  it.each([
    ['WORKER_STARTUP_FAILED', 'Blocked by CSP'],
    ['WORKER_RUNTIME_ERROR', 'Uncaught TypeError: Cannot read properties of undefined'],
    ['WORKER_MESSAGE_ERROR', 'Failed to clone payload'],
  ] as const)('classifies %s with message %s as WORKER_CRASH', (reason, message) => {
    const err = Object.assign(new Error(message), {
      workerDiagnostics: {
        worker_crash_reason: reason,
        worker_file: 'converter.worker-abc.js',
        worker_phase: reason === 'WORKER_STARTUP_FAILED' ? 'startup' : 'converting',
      },
    });
    expect(categorizeError(err)).toBe('WORKER_CRASH');
  });

  it('preserves OUT_OF_MEMORY, FFMPEG_ERROR, INVALID_ARCHIVE, and non-worker UNKNOWN categories', () => {
    expect(categorizeError(Object.assign(new Error('ffmpeg failed'), {
      workerDiagnostics: { worker_crash_reason: 'WORKER_RUNTIME_ERROR' },
    }))).toBe('FFMPEG_ERROR');
    expect(categorizeError(Object.assign(new Error('out of memory'), {
      workerDiagnostics: { worker_crash_reason: 'WORKER_RUNTIME_ERROR' },
    }))).toBe('OUT_OF_MEMORY');
    expect(categorizeError(new Error('corrupt zip archive'))).toBe('INVALID_ARCHIVE');
    expect(categorizeError(Object.assign(new Error('unexpected failure'), {
      workerDiagnostics: { worker_crash_reason: 'secret.zip' },
    }))).toBe('UNKNOWN');
  });
});

describe('trackEvent', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('forwards conversion_start, separate worker_retry_recovered, conversion_success, and conversion_failed without undefined fields', () => {
    const track = vi.fn();
    vi.stubGlobal('window', { umami: { track } });

    trackEvent('conversion_start', {
      direction: 'java-to-java',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      source_java_version: '1.20.4',
      detection: 'auto_detected',
      opt_gui: false,
      opt_audio_reencode: false,
      user_type: 'first_time',
      usage_tier: '1st',
      ui_lang: 'ja',
      worker_file: 'converter.worker-abc.js',
    });

    expect(track).toHaveBeenLastCalledWith('conversion_start', {
      direction: 'java-to-java',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      source_java_version: '1.20.4',
      detection: 'auto_detected',
      opt_gui: false,
      opt_audio_reencode: false,
      user_type: 'first_time',
      usage_tier: '1st',
      ui_lang: 'ja',
      worker_file: 'converter.worker-abc.js',
    });

    trackEvent('worker_retry_started', {
      direction: 'java-to-java',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      source_java_version: '1.20.4',
      worker_retry: 'WORKER_RETRY_STARTED',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 2,
    });

    expect(track).toHaveBeenLastCalledWith('worker_retry_started', {
      direction: 'java-to-java',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      source_java_version: '1.20.4',
      worker_retry: 'WORKER_RETRY_STARTED',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 2,
    });

    trackEvent('worker_retry_recovered', {
      direction: 'java-to-java',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      source_java_version: '1.20.4',
      worker_recovery: 'WORKER_RETRY_RECOVERED',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 2,
    });

    expect(track).toHaveBeenLastCalledWith('worker_retry_recovered', {
      direction: 'java-to-java',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      source_java_version: '1.20.4',
      worker_recovery: 'WORKER_RETRY_RECOVERED',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 2,
    });

    trackEvent('conversion_success', {
      direction: 'java-to-bedrock',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      duration_tier: '<5s',
      file_count_tier: '<100',
      has_audio: false,
      has_animations: false,
      opt_audio_reencode: false,
      skip_reason_top: 'NONE',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 2,
    });

    expect(track).toHaveBeenLastCalledWith('conversion_success', {
      direction: 'java-to-bedrock',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      duration_tier: '<5s',
      file_count_tier: '<100',
      has_audio: false,
      has_animations: false,
      opt_audio_reencode: false,
      skip_reason_top: 'NONE',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 2,
    });

    trackEvent('conversion_failed', {
      direction: 'java-to-bedrock',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      error_category: 'WORKER_CRASH',
      error_message: 'Worker error without diagnostics',
      error_name: 'WorkerError',
      error_site: 'worker_onerror',
      opt_audio_reencode: false,
      size_tier: '<10MB',
      worker_crash_reason: getWorkerCrashReasonForAnalytics(undefined),
      worker_event_kind: undefined,
      worker_file: 'converter.worker-abc.js',
      worker_error_file: undefined,
      worker_phase: undefined,
      worker_attempt: 1,
    });

    expect(track).toHaveBeenLastCalledWith('conversion_failed', {
      direction: 'java-to-bedrock',
      java_version: '1.21.4',
      bedrock_version: '1.21.50',
      error_category: 'WORKER_CRASH',
      error_message: 'Worker error without diagnostics',
      error_name: 'WorkerError',
      error_site: 'worker_onerror',
      opt_audio_reencode: false,
      size_tier: '<10MB',
      worker_file: 'converter.worker-abc.js',
      worker_attempt: 1,
    });
  });
});

describe('sanitizeErrorMessage', () => {
  it('masks exact sensitiveFileName, encoded/stem variants, quoted filenames with spaces, Unicode paths, and Unicode filenames', () => {
    expect(
      sanitizeErrorMessage(
        new Error('Failed to parse My Custom Pack (v2).zip: corrupt header'),
        'My Custom Pack (v2).zip'
      )
    ).toBe('Failed to parse [file]: corrupt header');

    expect(
      sanitizeErrorMessage(
        new Error('Stem My%20Custom%20Pack%20(v2) and My Custom Pack (v2) leaked'),
        'My Custom Pack (v2).zip'
      )
    ).toBe('Stem [file] and [file] leaked');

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

  it('masks UUIDs, IPv4, extension URLs, UNC/backslash paths, secrets, JSON snippets, quoted free text, and non-ASCII text', () => {
    const msg = sanitizeErrorMessage(
      new Error(
        'Failed for 550e8400-e29b-41d4-a716-446655440000 at 192.168.1.42 from chrome-extension://abcdef/secret.js and data:text/plain,Alice and \\\\server\\Alice\\pack.mcaddon and Users\\Alice\\file and token=supersecret Bearer eyJhbGci.abc'
      )
    );
    expect(msg).not.toContain('550e8400');
    expect(msg).not.toContain('192.168.1.42');
    expect(msg).not.toContain('chrome-extension');
    expect(msg).not.toContain('Alice');
    expect(msg).not.toContain('server');
    expect(msg).not.toContain('supersecret');
    expect(msg).not.toContain('eyJhbGci');
    expect(msg).toContain('[uuid]');
    expect(msg).toContain('[ip]');
    expect(msg).toContain('[url]');
    expect(msg).toContain('[path]');
    expect(msg).toContain('token=[redacted]');
    expect(msg).toContain('Bearer [redacted]');

    const jsonErr = sanitizeErrorMessage(
      new SyntaxError('Unexpected token \'a\', "Alice Private Pack" is not valid JSON')
    );
    expect(jsonErr).not.toContain('Alice');
    expect(jsonErr).not.toContain('Private Pack');
    expect(jsonErr).toContain('"[json]" is not valid JSON');

    const quotedAndNonAscii = sanitizeErrorMessage(
      new Error('Unexpected entry "AliceSecret" for 田中太郎')
    );
    expect(quotedAndNonAscii).not.toContain('AliceSecret');
    expect(quotedAndNonAscii).not.toContain('田中太郎');
    expect(quotedAndNonAscii).toBe('Unexpected entry "[text]" for [text]');

    expect(sanitizeErrorMessage(new Error('Missing\x07\x1bfile "My Pack.mcworld"'))).toBe(
      'Missing file "[file]"'
    );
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

describe('getErrorNameForAnalytics', () => {
  it('returns NoErrorObject for a falsy throw', () => {
    expect(getErrorNameForAnalytics(undefined)).toBe('NoErrorObject');
    expect(getErrorNameForAnalytics(null)).toBe('NoErrorObject');
    expect(getErrorNameForAnalytics('')).toBe('NoErrorObject');
  });

  it('allows built-in error class names only', () => {
    expect(getErrorNameForAnalytics(new TypeError('secret.zip'))).toBe('TypeError');
    expect(getErrorNameForAnalytics(new RangeError('Maximum call stack'))).toBe('RangeError');
    expect(getErrorNameForAnalytics(new SyntaxError('bad json'))).toBe('SyntaxError');
  });

  it('rounds custom and arbitrary names to OtherError / UnknownError', () => {
    class SecretPackError extends Error { override name = 'SecretPackError'; }
    expect(getErrorNameForAnalytics(new SecretPackError('x'))).toBe('OtherError');
    expect(getErrorNameForAnalytics(new Error('plain'))).toBe('UnknownError');
    expect(getErrorNameForAnalytics('thrown string with /Users/alice/pack.zip')).toBe('UnknownError');
    expect(getErrorNameForAnalytics({ name: 'TypeError: secret.zip' })).toBe('OtherError');
  });

  it('keeps only the allowlisted DOMException name', () => {
    expect(getErrorNameForAnalytics(new DOMException('no space', 'QuotaExceededError')))
      .toBe('DOMException:QuotaExceededError');
    expect(getErrorNameForAnalytics(new DOMException('x', 'SecretCustomError')))
      .toBe('DOMException:Other');
  });

  it('restores an allowlisted name carried across the worker boundary', () => {
    const err = new Error('Maximum call stack size exceeded');
    err.name = 'RangeError';
    expect(getErrorNameForAnalytics(err)).toBe('RangeError');
    const dom = new Error('quota');
    dom.name = 'DOMException:QuotaExceededError';
    expect(getErrorNameForAnalytics(dom)).toBe('DOMException:QuotaExceededError');
    const forged = new Error('x');
    forged.name = 'DOMException:../../secret';
    expect(getErrorNameForAnalytics(forged)).toBe('OtherError');
  });

  it('labels a plain error with worker diagnostics as WorkerError', () => {
    const err = new Error('Worker runtime error') as Error & { workerDiagnostics: object };
    err.workerDiagnostics = { worker_crash_reason: 'WORKER_RUNTIME_ERROR' };
    expect(getErrorNameForAnalytics(err)).toBe('WorkerError');
  });
});

describe('getErrorSiteForAnalytics', () => {
  it('prefers the recorded site, then the worker crash reason, then the fallback', () => {
    const recorded = Object.assign(new Error('x'), { errorSiteForAnalytics: 'worker_catch' });
    expect(getErrorSiteForAnalytics(recorded, 'convert_catch')).toBe('worker_catch');
    const forged = Object.assign(new Error('x'), { errorSiteForAnalytics: '/Users/alice' });
    expect(getErrorSiteForAnalytics(forged, 'convert_catch')).toBe('convert_catch');
    const crashed = Object.assign(new Error('x'), {
      workerDiagnostics: { worker_crash_reason: 'WORKER_RUNTIME_ERROR' },
    });
    expect(getErrorSiteForAnalytics(crashed, 'convert_catch')).toBe('worker_onerror');
    expect(getErrorSiteForAnalytics(new Error('x'), 'convert_catch')).toBe('convert_catch');
    expect(getErrorSiteForAnalytics(undefined, 'convert_catch')).toBe('convert_catch');
  });

  it('validates stored snapshot values against the allowlists', () => {
    expect(isAnalyticsErrorName('TypeError')).toBe(true);
    expect(isAnalyticsErrorName('DOMException:AbortError')).toBe(true);
    expect(isAnalyticsErrorName('secret.zip')).toBe(false);
    expect(isAnalyticsErrorSite('worker_catch')).toBe(true);
    expect(isAnalyticsErrorSite('runtime_error')).toBe(false);
  });
});
