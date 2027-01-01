import { describe, expect, it, vi } from 'vitest';
import { getTranslation, SUPPORTED_LANGUAGES } from './i18n';
import { getReportStrings } from './i18n/report';
import { observeZeroConversion, zeroConversionMessage } from './report-diagnostics';
import type { ConversionResult, ZeroConversionReason } from './pack/types';
import {
  buildFullReportPayload,
  buildQuickSnapshotPayload,
  capturePreflightRejection,
  deriveDirection,
  formatFullReportText,
  formatDiagnosticSummary,
  getCandidateCountBand,
  formatQuickReportText,
  getCoarseEnv,
  getCountBand,
  getSizeBand,
  isValidLastConversion,
  isValidReportSelection,
  maskLogForReport,
  submitReportOnce,
  retryAfterSeconds,
  reportContextForEntry,
  validateCreditDisplayName,
  type LastConversion,
  type QuickReportLabels,
  type ReportDraft,
  type ReportFormatLabels,
} from './report';

const basisLabels = {
  manual: '手動選択',
  format_candidate: 'JE形式候補',
  minimum: 'BE下限',
  user_correction: '報告時の訂正',
  unknown: '根拠なし',
};

const quickLabels: QuickReportLabels = {
  diag: 'エラー診断',
  source: '変換元',
  target: '変換先',
  direction: '変換方向',
  basis: '根拠',
  declared: '宣言値',
  reference: '参照候補',
  sizeCount: '容量帯・件数帯',
  version: 'PackBridge バージョン',
  env: '端末環境分類',
  excluded: '送信しない情報',
  excludedVal: 'パック本体、ファイル名、個人情報、生ログ',
  unselectedText: '未選択',
  unknownText: '不明',
  editionJavaLong: 'Java 版',
  editionBedrockLong: 'Bedrock 版',
  basisLabels,
};

const fullLabels: ReportFormatLabels = {
  kind: '種類',
  kindLabel: '変換',
  summary: '何が起きましたか？',
  expected: '期待と実際',
  steps: '再現手順',
  contact: '連絡先',
  anonymousValue: '匿名（未記入）',
  sourceLabel: '変換元',
  targetLabel: '変換先',
  directionLabel: '変換方向',
  basisLabel: '根拠',
  declaredLabel: '宣言値',
  referenceLabel: '参照候補',
  unselectedText: '未選択',
  editionJavaLong: 'Java 版',
  editionBedrockLong: 'Bedrock 版',
  basisLabels,
  fieldDiag: '診断要約',
  fieldRawLog: '生ログ（既定OFF）',
  fieldFile: 'ファイル名（既定OFF）',
  fieldEnv: '端末環境分類',
  fieldVersion: 'PackBridge バージョン',
};

const sampleCtx: LastConversion = {
  attemptId: 'att-1',
  stage: 'convert',
  reason: 'conversion_error',
  detail: 'models_uv',
  sizeBand: '10-50 MiB',
  countBand: '501-2000',
  countKind: 'target',
  sourceEdition: 'java',
  sourceVersion: '1.21.4',
  targetEdition: 'bedrock',
  targetVersion: '1.26.70',
  declaredFormat: '46',
  sourceBasis: 'format_candidate',
  referenceVersion: '1.21.4',
  direction: 'java-to-bedrock',
  fileName: 'secret_personal_pack.zip',
  fileSize: 15 * 1024 * 1024,
  log: 'Error at C:\\Users\\alice\\secret_pack\\model.json (alice@example.com)',
};

describe('coarse buckets, env, and direction derivation', () => {
  it('classifies coarse size bands on 10/50/100 MiB boundaries', () => {
    const MiB = 1024 * 1024;
    expect(getSizeBand(5 * MiB)).toBe('<10 MiB');
    expect(getSizeBand(10 * MiB)).toBe('10-50 MiB');
    expect(getSizeBand(50 * MiB)).toBe('50-100 MiB');
    expect(getSizeBand(101 * MiB)).toBe('>100 MiB');
    expect(getSizeBand(-1)).toBe('unknown');
  });

  it('classifies coarse count bands on 100/500/2000/25001 boundaries and never fabricates totals', () => {
    expect(getCountBand(50)).toBe('<=100');
    expect(getCountBand(250)).toBe('101-500');
    expect(getCountBand(1500)).toBe('501-2000');
    expect(getCountBand(25000)).toBe('2001-25000');
    expect(getCountBand(25001, true)).toBe('>=25001');
    expect(getCountBand(400, true)).toBe('unknown');
  });

  it('returns only coarse browser & OS categories without raw UA', () => {
    expect(getCoarseEnv('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/134.0.0.0 Safari/537.36')).toEqual({
      browser: 'chromium',
      os: 'desktop',
    });
    expect(getCoarseEnv('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1')).toEqual({
      browser: 'webkit',
      os: 'ios',
    });
    expect(getCoarseEnv('Mozilla/5.0 (Android 15; Mobile; rv:136.0) Gecko/136.0 Firefox/136.0')).toEqual({
      browser: 'firefox',
      os: 'android',
    });
  });

  it('derives direction only when both editions are known', () => {
    expect(deriveDirection('java', 'bedrock')).toBe('java-to-bedrock');
    expect(deriveDirection('java', '')).toBeUndefined();
    expect(deriveDirection('', 'bedrock')).toBeUndefined();
  });
});

describe('quick report snapshot safety', () => {
  it('excludes fileName, raw logs, personal info, and full UA from quick payload and text', () => {
    const env = { browser: 'chromium' as const, os: 'desktop' as const };
    const payload = buildQuickSnapshotPayload(sampleCtx, env);
    expect(payload.stage).toBe('convert');
    expect(payload.reason).toBe('conversion_error');
    expect(payload.detail).toBe('models_uv');
    expect(payload.direction).toBe('java-to-bedrock');
    expect(payload.file_name).toBeUndefined();
    expect(payload.log).toBeUndefined();
    expect(payload.email).toBeUndefined();

    const text = formatQuickReportText(sampleCtx, env, quickLabels);
    expect(text).toContain('convert / conversion_error / models_uv');
    expect(text).toContain('10-50 MiB / 501-2000');
    expect(text).not.toContain('secret_personal_pack.zip');
    expect(text).not.toContain('alice@example.com');
  });

  it('distinguishes targetEdition=unselected during preview rejection', () => {
    const previewCtx: LastConversion = {
      attemptId: 'att-2',
      stage: 'preview',
      reason: 'too_many_files',
      detail: 'file_cap',
      sizeBand: '>100 MiB',
      countBand: '>=25001',
      countKind: 'scanned',
      direction: '',
      fileName: 'huge.zip',
      fileSize: 150 * 1024 * 1024,
      log: '',
    };
    const payload = buildQuickSnapshotPayload(previewCtx, { browser: 'webkit', os: 'ios' });
    expect(payload.source_edition).toBe('unknown');
    expect(payload.target_edition).toBe('unselected');
    expect(payload.direction).toBe('unknown');
  });
});

describe('full report omission & masking rules', () => {
  it('omits unselected optional keys, fake email, and raw log/file by default', () => {
    const draft: ReportDraft = {
      kind: 'ui',
      summary: 'ボタンが重なる',
      expected: '',
      steps: '',
      contact: '',
      sourceEdition: '',
      sourceVersion: '',
      targetEdition: '',
      targetVersion: '',
    };
    const payload = buildFullReportPayload(
      draft,
      sampleCtx,
      { browser: 'chromium', os: 'desktop' },
      { diag: true, version: true, env: true, rawLog: false, file: false },
      '表示・UI'
    );
    expect(payload.contact).toBeUndefined();
    expect(payload.email).toBeUndefined();
    expect(payload.source_edition).toBeUndefined();
    expect(payload.direction).toBeUndefined();
    expect(payload.file_info).toBeUndefined();
    expect(payload.log).toBeUndefined();
  });

  it('does not re-attach declared/reference metadata after user_correction and masks paths in opt-in raw logs', () => {
    const draft: ReportDraft = {
      kind: 'conversion',
      summary: 'UVずれ',
      expected: '',
      steps: '',
      contact: '',
      sourceEdition: 'java',
      sourceVersion: '1.20.4',
      targetEdition: 'bedrock',
      targetVersion: '1.26.70',
      sourceBasis: 'user_correction',
      declaredFormat: '46',
      referenceVersion: '1.21.4',
    };
    const payload = buildFullReportPayload(
      draft,
      sampleCtx,
      { browser: 'chromium', os: 'desktop' },
      { diag: true, version: false, env: true, rawLog: true, file: false },
      '変換'
    );
    expect(payload.app_version).toBeUndefined();
    expect(payload.source_basis).toBe('user_correction');
    expect(payload.declared_format).toBeUndefined();
    expect(payload.reference_version).toBeUndefined();
    expect(payload.log).toContain('[path]');
    expect(payload.log).toContain('[redacted-email]');
    expect(payload.log).not.toContain('alice');

    const text = formatFullReportText(
      draft,
      sampleCtx,
      { browser: 'chromium', os: 'desktop' },
      { diag: true, version: false, env: true, rawLog: false, file: false },
      fullLabels
    );
    expect(text).not.toContain('secret_personal_pack.zip');
  });

  it('masks Windows/Unix paths cleanly', () => {
    expect(maskLogForReport('Failed at /Users/bob/pack.zip and C:\\Users\\bob\\a.png')).toBe(
      'Failed at [path] and [path]'
    );
  });
});

describe('credit display name validation (1..24 chars)', () => {
  it('accepts normal multilingual names up to 24 characters', () => {
    expect(validateCreditDisplayName('くき')).toEqual({ valid: true });
    expect(validateCreditDisplayName('Alex_MC 123')).toEqual({ valid: true });
    expect(validateCreditDisplayName('简体中文玩家')).toEqual({ valid: true });
    expect(validateCreditDisplayName('a'.repeat(24))).toEqual({ valid: true });
  });

  it('rejects empty, >24 chars, bad whitespace, control/bidi, contact, URL, and markup', () => {
    expect(validateCreditDisplayName('')).toEqual({ valid: false, reason: 'empty' });
    expect(validateCreditDisplayName('a'.repeat(25))).toEqual({ valid: false, reason: 'too_long' });
    expect(validateCreditDisplayName(' lead')).toEqual({ valid: false, reason: 'whitespace' });
    expect(validateCreditDisplayName('a  b')).toEqual({ valid: false, reason: 'whitespace' });
    expect(validateCreditDisplayName('bad\u202Ename')).toEqual({ valid: false, reason: 'control_or_bidi' });
    expect(validateCreditDisplayName('test@example.com')).toEqual({ valid: false, reason: 'contact' });
    expect(validateCreditDisplayName('+81 90-1234-5678')).toEqual({ valid: false, reason: 'contact' });
    expect(validateCreditDisplayName('https://example.com')).toEqual({ valid: false, reason: 'url' });
    expect(validateCreditDisplayName('<b>name</b>')).toEqual({ valid: false, reason: 'markup' });
  });
});

describe('snapshot guard and submitReportOnce state classification', () => {
  it('validates stored LastConversion snapshots', () => {
    expect(isValidLastConversion(sampleCtx)).toBe(true);
    expect(isValidLastConversion({ stage: 'invalid' })).toBe(false);
    expect(isValidLastConversion(null)).toBe(false);
  });

  it('does not trust an unverified receipt, classifies 429/offline and timeout separately', async () => {
    const fetchConfirmed = vi.fn(async () =>
      new Response(JSON.stringify({ receipt_id: 'REC-123' }), { status: 200 })
    );
    const res1 = await submitReportOnce({ summary: 'a' }, {
      fetchImpl: fetchConfirmed as unknown as typeof fetch,
      isOnline: () => true,
    });
    expect(res1).toEqual({ status: 'ack_unconfirmed', reason: 'unverified_ack' });
    expect(fetchConfirmed).toHaveBeenCalledTimes(1);

    const fetchAckOnly = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const res2 = await submitReportOnce({ summary: 'a' }, {
      fetchImpl: fetchAckOnly as unknown as typeof fetch,
      isOnline: () => true,
    });
    expect(res2).toEqual({ status: 'ack_unconfirmed', reason: 'unverified_ack' });

    const fetch429 = vi.fn(async () => new Response('', { status: 429, headers: { 'Retry-After': '30' } }));
    const res3 = await submitReportOnce({ summary: 'a' }, {
      fetchImpl: fetch429 as unknown as typeof fetch,
      isOnline: () => true,
    });
    expect(res3).toEqual({ status: 'rejected', reason: 'rate_limited', retryAfterSec: 30 });

    const fetchAbort = vi.fn(async () => {
      const err = new Error('aborted');
      err.name = 'AbortError';
      throw err;
    });
    const res4 = await submitReportOnce({ summary: 'a' }, {
      fetchImpl: fetchAbort as unknown as typeof fetch,
      isOnline: () => true,
    });
    expect(res4).toEqual({ status: 'unknown', reason: 'timeout' });

    const resOffline = await submitReportOnce({ summary: 'a' }, {
      fetchImpl: fetchConfirmed as unknown as typeof fetch,
      isOnline: () => false,
    });
    expect(resOffline).toEqual({ status: 'rejected', reason: 'offline' });
  });
});

describe('direct reporting boundary', () => {
  it.each([
    [{ receipt_id: 'not-a-receipt' }, 'ack_unconfirmed'],
    [{ ok: true }, 'ack_unconfirmed'],
    [{ ok: false, error: 'invalid' }, 'unknown'],
    [{ errors: [{}] }, 'unknown'],
    ['<!doctype html>', 'unknown'],
  ] as const)('does not infer durable receipt from %j', async (body, status) => {
    const mock = vi.fn(async (_: RequestInfo | URL, options?: RequestInit) => {
      return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
    });
    const result = await submitReportOnce({ summary: 'demo' }, {
      fetchImpl: mock, isOnline: () => true,
    });
    expect(result.status).toBe(status);
    expect(mock).toHaveBeenCalledOnce();
    expect(new Headers(mock.mock.calls[0][1]?.headers).has('Idempotency-Key')).toBe(false);
  });

  it.each([
    { packLoad: 'private.zip' }, { fileName: {} }, { fileSize: -1 }, { log: [] }, { sizeBand: 'not a valid band' },
    { countKind: 'wrong' }, { countBand: '123' }, { sourceBasis: 'fake' },
    { referenceVersion: 'other/unsafe' }, { declaredMinimum: 'not a version' },
    { sourceVersion: 'made-up' }, { targetVersion: 'anything' },
  ])('drops malformed session snapshots (%j)', fields => {
    expect(isValidLastConversion({ ...sampleCtx, ...fields })).toBe(false);
  });

  it.each([
    ['too_many_files', 'file_cap', '>=25001'],
    ['too_many_entries', 'entry_cap', '>=30001'],
    ['compression_ratio', 'ratio_cap', 'unknown'],
    ['unsupported_extension', 'extension_check', 'unknown'],
    ['invalid_pack', 'pack_validation', 'unknown'],
  ] as const)('captures %s before clearing input without a guessed version or file count', (reason, detail, count) => {
    const context = capturePreflightRejection({ name: 'private/path/test.rar', size: 42 }, reason, 'unknown');
    expect(isValidLastConversion(context)).toBe(true);
    const payload = buildQuickSnapshotPayload(context, { browser: 'webkit', os: 'ios' });
    expect(payload).toMatchObject({
      reason, detail, direction: 'unknown', source_edition: 'unknown', target_edition: 'unselected',
      count_band: count, count_kind: count === 'unknown' ? 'unknown' : 'scanned',
    });
    expect(payload).not.toHaveProperty('file_info');
    expect(JSON.stringify(payload)).not.toContain('private');
  });
});

describe('Full report declarations without an exact source', () => {
  const draft: ReportDraft = {
    kind: 'conversion', summary: 'Failed', expected: '', steps: '', contact: '',
    sourceEdition: 'bedrock', sourceVersion: '', targetEdition: 'java', targetVersion: '1.16.2',
    sourceBasis: 'minimum', declaredMinimum: '1.21.60', referenceVersion: '1.21.50',
  };
  const options = { diag: true, version: true, env: true, rawLog: false, file: false };
  const env = { browser: 'other', os: 'other' } as const;
  it('discloses the manifest minimum separately from the reference and does not invent the version', () => {
    const data = buildFullReportPayload(draft, null, env, options, 'Conversion');
    expect(data).toMatchObject({ source_basis: 'minimum', declared_minimum: '1.21.60', reference_version: '1.21.50' });
    expect(data).not.toHaveProperty('source_version');
    const text = formatFullReportText(draft, null, env, options, fullLabels);
    expect(text).toContain('1.21.60');
    expect(text).toContain('1.21.50');
  });
  it('omits the declaration after clearing the source', () => {
    const data = buildFullReportPayload({ ...draft, sourceEdition: '' }, null, env, options, 'Conversion');
    expect(data).not.toHaveProperty('declared_minimum');
    expect(data).not.toHaveProperty('reference_version');
  });
});

describe('report context before errors or after a clean conversion', () => {
  const selected = {
    source: 'selection',
    sourceEdition: 'java', sourceVersion: '1.18.0', sourceBasis: 'manual',
    targetEdition: 'bedrock', targetVersion: '1.26.70', declaredFormat: '8',
  };

  it('prefills versions without enabling diagnostics for a selection', () => {
    expect(isValidReportSelection(selected)).toBe(true);
    expect(isValidLastConversion(selected)).toBe(false);
    expect(isValidReportSelection(sampleCtx)).toBe(false);
    expect(isValidReportSelection({
      source: 'selection', sourceEdition: 'bedrock', sourceVersion: '', sourceBasis: 'minimum',
      declaredMinimum: '1.21.60', referenceVersion: '1.21.50', targetEdition: 'java', targetVersion: '26.4.0',
    })).toBe(true);
  });

  it.each([{ source: 'other' }, { sourceEdition: 'other' }, { sourceVersion: 'x' },
    { declaredMinimum: '1.21.60' }, { targetVersion: '' }, { targetEdition: 'java' }])(
    'rejects inconsistent selection %j', fields => {
      expect(isValidReportSelection({ ...selected, ...fields })).toBe(false);
    });
});

describe('report throttling and context handoff', () => {
  const now = Date.UTC(2026, 11, 30, 14, 59, 40, 700);

  it.each([
    ['0019', 19],
    ['0', 0],
    ['Wed, 30 Dec 2026 15:00:00 GMT', 20],
    ['Wednesday, 30-Dec-26 15:00:00 GMT', 20],
    ['Wed Dec 30 15:00:00 2026', 20],
    ['Wed, 30 Dec 2026 14:59:40 GMT', 0],
    ['Wed, 30 Dec 2026 14:59:41 GMT', 1],
    ['Sunday, 06-Nov-94 08:49:37 GMT', 0],
    ['Thu, 31 Feb 2028 15:00:00 GMT', undefined],
    ['Wed, 30 Dec 2026 15:00:00', undefined],
    ['2026-12-30', undefined], ['-1', undefined], ['1.5', undefined], ['1e2', undefined],
    ['9'.repeat(80), undefined], ['invalid', undefined], [null, undefined],
  ] as const)('handles Retry-After %s without guessing a delay', (header, wait) => {
    expect(retryAfterSeconds(header, now)).toBe(wait);
  });

  it('accepts the server deadline without automatically resending', async () => {
    const fetchImpl = vi.fn(async () => new Response('', {
      status: 429, headers: { 'Retry-After': 'Wed, 30 Dec 2026 15:00:00 GMT' },
    }));
    const time = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      expect(await submitReportOnce({ summary: 'test' }, { fetchImpl, isOnline: () => true })).toEqual({
        status: 'rejected', reason: 'rate_limited', retryAfterSec: 20,
      });
      expect(fetchImpl).toHaveBeenCalledOnce();
    } finally {
      time.mockRestore();
    }
  });

  it('never recovers an earlier failure on direct entry or from a query parameter alone', () => {
    const failed = { ...sampleCtx, source: 'conversion_error' };
    expect(reportContextForEntry(failed, null)).toBeNull();
    expect(reportContextForEntry(failed, 'conversion')).toBeNull();
    for (const from of ['limit', 'conversion']) {
      const entry = { ...failed, reportEntry: from };
      expect(reportContextForEntry(entry, from)).toBe(entry);
      expect(reportContextForEntry(entry, null)).toBeNull();
      expect(reportContextForEntry(entry, 'external')).toBeNull();
      expect(reportContextForEntry({ ...entry, attemptId: '' }, from)).toBeNull();
    }
  });

  it('can still prefill version fields without implicit diagnostics', () => {
    const selected = { source: 'selection', sourceEdition: 'java', sourceVersion: '1.21.4',
      targetEdition: 'bedrock', targetVersion: '1.26.70' };
    expect(reportContextForEntry(selected, null)).toEqual(selected);
    const completed = { ...sampleCtx, source: 'conversion_warning', stage: 'complete' };
    const manual = reportContextForEntry(completed, null);
    expect(manual).toMatchObject(selected);
    expect(manual).not.toHaveProperty('log');
    expect(manual).not.toHaveProperty('fileName');
    expect(reportContextForEntry({ ...completed, reportEntry: 'conversion' }, 'conversion')?.source).toBe('conversion_warning');
  });
});

describe('fixed anonymous failure details', () => {
  const env = { browser: 'chromium', os: 'android' } as const;
  const draft: ReportDraft = {
    kind: 'conversion', summary: 'test', expected: '', steps: '', contact: '',
    sourceEdition: '', sourceVersion: '', targetEdition: '', targetVersion: '',
  };
  const include = { diag: true, version: true, env: true, rawLog: false, file: false };
  const privateText = 'PRIVATE_TOKEN/secret.zip?x=mail@example.invalid';
  const zero = { ...sampleCtx, reason: 'zero_converted', detail: 'zero_output', source: 'zero_converted' } as const;

  it.each([
    [0, '0'], [1, '1-100'], [100, '1-100'], [101, '101-500'],
    [500, '101-500'], [501, '501-2000'], [2000, '501-2000'], [2001, '2001-25000'],
    [25000, '2001-25000'], [25001, '>=25001'], [undefined, 'unknown'], [null, 'unknown'],
    [-1, 'unknown'], [1.1, 'unknown'], [NaN, 'unknown'], [Infinity, 'unknown'],
    [Number.MAX_SAFE_INTEGER + 1, 'unknown'], ['1', 'unknown'], [privateText, 'unknown'],
  ] as const)('bands classified candidates %s as %s', (n, band) => {
    expect(getCandidateCountBand(n)).toBe(band);
  });

  it.each(['NO_CONVERTIBLE_ASSETS', 'UNSUPPORTED_TARGET', 'FORMAT_OR_DECODE_FAILED', 'MIXED_OR_UNKNOWN'] as const)(
    'keeps %s in the preview, copy, quick and optional full report only', zeroConversionReason => {
      const ctx: LastConversion = { ...zero, zeroConversionReason, candidateCountBand: zeroConversionReason === 'NO_CONVERTIBLE_ASSETS' ? '0' : '1-100' };
      expect(isValidLastConversion(ctx)).toBe(true);
      for (const lang of ['ja', 'en', 'zh', 'ko', 'tl', 'es', 'fr', 'de'] as const) {
        const quick = buildQuickSnapshotPayload(ctx, env, lang);
        const full = buildFullReportPayload(draft, ctx, env, include, 'Test', lang);
        const preview = formatDiagnosticSummary(ctx, lang);
        expect(quick.zero_converted_reason).toBe(zeroConversionReason);
        expect(quick.candidate_count_band).toBe(ctx.candidateCountBand);
        expect(quick.error_hint.trim()).toBeTruthy();
        for (const key of ['zero_converted_reason', 'candidate_count_band', 'error_hint']) {
          expect(full[key]).toBe(quick[key]);
          expect(preview).toContain(quick[key]);
        }
        expect(formatQuickReportText(ctx, env, quickLabels, lang)).toContain(preview);
        expect(formatFullReportText(draft, ctx, env, include, fullLabels, lang)).toContain(preview);
        const off = { ...include, diag: false };
        expect(buildFullReportPayload(draft, ctx, env, off, 'Test', lang)).not.toHaveProperty('error_hint');
        expect(formatFullReportText(draft, ctx, env, off, fullLabels, lang)).not.toContain(zeroConversionReason);
      }
    },
  );

  it('keeps unmeasured counts distinct from measured zero, with no input label for scan limits', () => {
    const ctx = { ...zero, zeroConversionReason: 'MIXED_OR_UNKNOWN' } as const;
    expect(buildQuickSnapshotPayload(ctx, env).candidate_count_band).toBe('unknown');
    expect(buildQuickSnapshotPayload({ ...ctx, candidateCountBand: '0' }, env).candidate_count_band).toBe('0');
    const scan = capturePreflightRejection({ name: privateText, size: 235 }, 'too_many_files', 'unknown');
    const copy = formatQuickReportText(scan, env, quickLabels, 'ja');
    expect(copy).toContain(getReportStrings('ja').countKindScanned);
    expect(copy).not.toContain(getReportStrings('ja').countKindTarget);
  });

  it.each(SUPPORTED_LANGUAGES)('labels the input count separately from candidates without renaming target in %s', lang => {
    const ctx: LastConversion = { ...zero, zeroConversionReason: 'UNSUPPORTED_TARGET', candidateCountBand: '1-100' };
    const text = getReportStrings(lang);
    for (const payload of [buildQuickSnapshotPayload(ctx, env, lang), buildFullReportPayload(draft, ctx, env, include, 'Test', lang)]) {
      expect(payload).toMatchObject({ count_kind: 'target', count_band: '501-2000', candidate_count_band: '1-100' });
    }
    for (const copy of [formatQuickReportText(ctx, env, quickLabels, lang), formatFullReportText(draft, ctx, env, include, fullLabels, lang)]) {
      expect(copy).toContain('501-2000 (' + text.countKindTarget + ')');
      expect(copy).toContain(text.hint_CANDIDATES + ': 1-100');
    }
  });

  const file = { name: privateText, size: 235 };
  it.each(['INVALID_PACK', 'INVALID_PACK_JAVA', 'INVALID_PACK_BEDROCK', 'INVALID_PACK_EDITION',
    'INVALID_PACK_MULTIPLE', 'UNSUPPORTED_PACK_VERSION'])('retains only the fixed validation code %s', code => {
    const ctx = capturePreflightRejection(file, code === 'UNSUPPORTED_PACK_VERSION' ? 'unsupported_version' : 'invalid_pack', 'unknown', code);
    for (const stage of ['preview', 'convert'] as const) {
      const sample = { ...ctx, stage };
      const quick = buildQuickSnapshotPayload(sample, env);
      expect(quick.pack_validation_code).toBe(code);
      expect(quick.error_hint).toBeTruthy();
      expect(quick.ext_class).toBeUndefined();
      expect(formatDiagnosticSummary(sample)).toContain(code);
      expect(buildFullReportPayload(draft, sample, env, include, 'Test').pack_validation_code).toBe(code);
    }
  });

  it.each([['.RAR', 'rar'], ['.jar', 'jar'], ['.7z', '7z'], ['', 'folder_or_none'], ['.private', 'other']])(
    'reports only the extension class %s', (suffix, expected) => {
      const ctx = capturePreflightRejection({ name: 'PRIVATE_TOKEN' + suffix, size: 4 }, 'unsupported_extension', 'unknown');
      const payload = buildQuickSnapshotPayload(ctx, env);
      expect(payload.ext_class).toBe(expected);
      expect(formatDiagnosticSummary(ctx)).toContain(expected);
      expect(JSON.stringify(payload)).not.toContain('PRIVATE_TOKEN');
      expect(buildFullReportPayload(draft, ctx, env, include, 'Test').ext_class).toBe(expected);
    });

  it.each(['file', 'zip', 'pack'] as const)('recognizes pack root conflicts during %s only after the file read', phase => {
    // inspectZipPreview itself calls packRoot, before inspectPack runs.
    const error = new Error('INVALID_PACK_MULTIPLE');
    const ctx = capturePreflightRejection(file, 'invalid_pack', 'standard', error, phase);
    const expected = phase === 'file' ? 'UNKNOWN' : 'INVALID_PACK_MULTIPLE';
    expect(buildQuickSnapshotPayload(ctx, env).pack_validation_code).toBe(expected);
    expect(formatDiagnosticSummary(ctx)).toContain(expected);
  });

  it('keeps old reports usable, never guesses a measured zero or a validation subtype', () => {
    expect(buildQuickSnapshotPayload(zero, env)).toMatchObject({
      zero_converted_reason: 'MIXED_OR_UNKNOWN', candidate_count_band: 'unknown',
    });
    const old = capturePreflightRejection(file, 'invalid_pack', 'unknown');
    expect(buildQuickSnapshotPayload(old, env).pack_validation_code).toBe('UNKNOWN');
    expect(buildQuickSnapshotPayload({ ...old, packValidationCode: 'UNSUPPORTED_PACK_VERSION' }, env).pack_validation_code).toBe('UNKNOWN');
    expect(buildQuickSnapshotPayload({ ...sampleCtx, candidateCountBand: '0' }, env)).not.toHaveProperty('candidate_count_band');
  });

  it.each([privateText, 'INVALID_PACK_JAVA ' + privateText, '__proto__', 'constructor', 'toString', 0, {}, [privateText]])(
    'does not echo arbitrary diagnostic data: %j', value => {
      const invalid = capturePreflightRejection(file, 'invalid_pack', 'unknown', value);
      expect(invalid.packValidationCode).toBeUndefined();
      for (const base of [zero, invalid, capturePreflightRejection(file, 'unsupported_extension', 'unknown')]) {
        const tainted = { ...base, error_hint: privateText, raw: privateText, candidateCountBand: value,
          zeroConversionReason: value, packValidationCode: value, extClass: value } as unknown as LastConversion;
        const result = buildQuickSnapshotPayload(tainted, env);
        const expected = base.reason === 'zero_converted'
          ? { zero_converted_reason: 'MIXED_OR_UNKNOWN', candidate_count_band: 'unknown' }
          : base.reason === 'invalid_pack' ? { pack_validation_code: 'UNKNOWN' } : { ext_class: 'unknown' };
        expect(result).toMatchObject(expected);
        expect(JSON.stringify([result, formatQuickReportText(tainted, env, quickLabels),
          buildFullReportPayload(draft, tainted, env, include, 'Test'),
          formatFullReportText(draft, tainted, env, include, fullLabels)])).not.toContain('PRIVATE_TOKEN');
      }
    },
  );

  it('limits quick declaration values to known single versions without changing opt-in version details', () => {
    for (const ctx of [
      { ...zero, declaredFormat: '234567891' },
      { ...zero, declaredFormat: '1-104' },
      { ...zero, sourceEdition: 'bedrock', sourceVersion: '', sourceBasis: 'minimum',
        referenceVersion: '1.21.50', declaredFormat: undefined, declaredMinimum: '1.21.60' },
    ] as const) {
      const data = buildQuickSnapshotPayload(ctx, env);
      expect(data.declared_format).toBeUndefined();
      expect(data.declared_minimum).toBeUndefined();
      expect(data.reference_version).toBe(ctx.referenceVersion);
      expect(formatQuickReportText(ctx, env, quickLabels)).not.toContain(ctx.declaredFormat ?? ctx.declaredMinimum);
    }
    expect(buildQuickSnapshotPayload(sampleCtx, env)).toMatchObject({
      declared_format: '46', source_version: '1.21.4', target_version: '1.26.70',
    });
  });
});

describe('technical report evidence', () => {
  const env = { browser: 'webkit', os: 'ios' } as const;
  const privateValue = 'PRIVATE_TOKEN/https://example.invalid/@secret/9d90041f.zip';
  const options = {
    direction: 'java-to-bedrock', enableGuiConversion: false, enableModelConversion: true,
    enableAudioReencode: false, enablePbrConversion: false,
  } as const;
  const zero = { ...sampleCtx, reason: 'zero_converted', detail: 'zero_output', source: 'zero_converted' } as const;
  const asset = (reason: string, filename = privateValue): ConversionResult => ({ filename, status: 'skipped', reason });

  it.each(SUPPORTED_LANGUAGES)('uses the visible option and section labels in %s', lang => {
    const t = getTranslation(lang);
    const details = [asset('GUI conversion disabled')];
    const message = zeroConversionMessage(t, {
      zeroConversionReason: 'UNSUPPORTED_TARGET', convertibleCandidateCount: 1,
      zeroConversionObservation: observeZeroConversion(details, options),
    });
    expect(message).toContain(t.enableGuiConversion);
    expect(message).toContain(t.betaFeatures);
    expect(message).not.toMatch(/[{}]/);
  });

  it('shows an action only for matching zero-output evidence without exposing processor text', () => {
    const t = getTranslation('ja');
    const message = (reason: ZeroConversionReason, reasons: string[], count = reasons.length, gui = false) => {
      const candidates = reasons.map(reason => asset(reason));
      return zeroConversionMessage(t, {
        zeroConversionReason: reason, convertibleCandidateCount: count,
        zeroConversionObservation: observeZeroConversion(candidates, { ...options, enableGuiConversion: gui }),
      });
    };

    expect(message('NO_CONVERTIBLE_ASSETS', [])).toBe(t.errorZeroNoAssets);
    expect(message('FORMAT_OR_DECODE_FAILED', ['Invalid or corrupt leaf texture'])).toBe(t.errorZeroPng);
    expect(message('FORMAT_OR_DECODE_FAILED', ['Invalid Java item or block PNG'])).toBe(t.errorZeroPng);
    expect(message('FORMAT_OR_DECODE_FAILED', ['TGA decode failed'])).toBe(t.errorZeroFormat);
    expect(message('UNSUPPORTED_TARGET', ['Unsupported or unmapped file'])).toBe(t.errorZeroUnmapped);
    const off = 'GUI conversion disabled';
    expect(message('UNSUPPORTED_TARGET', [off, off])).toContain(t.enableGuiConversion);
    expect(message('UNSUPPORTED_TARGET', [off, 'Unsupported or unmapped file'])).toBe(t.errorZeroTarget);
    expect(message('UNSUPPORTED_TARGET', [off], 1, true)).toBe(t.errorZeroTarget);
    expect(message('UNSUPPORTED_TARGET', [off + privateValue])).toBe(t.errorZeroTarget);
    expect(message('MIXED_OR_UNKNOWN', [off, 'Invalid or corrupt leaf texture'])).toBe(t.errorZeroConverted);
    expect(message('NO_CONVERTIBLE_ASSETS', [off])).toBe(t.errorZeroConverted);
  });

  it.each([
    ['GUI conversion disabled', false, 'gui', 'gui_off', 'GUI conversion disabled'],
    ['GUI image processing failed', true, 'gui', 'gui_on', 'GUI image processing failed'],
    ['Unmapped 1.20.2+ GUI sprite for this Bedrock target', false, 'gui', undefined, 'No Bedrock mapping for this Java GUI sprite'],
    ['Unmapped or unsupported Bedrock UI texture for target Java version', true, 'gui', undefined, 'No supported Java mapping for this Bedrock UI texture'],
    ['Invalid or corrupt leaf texture', false, 'block', undefined, 'Invalid or corrupt block texture'],
    ['TGA decode failed', true, 'texture', undefined, 'TGA decode failed'],
    ['Invalid sounds.json format', true, 'sound', undefined, 'Invalid Java sound event definitions'],
    ['PBR/Shader map conversion is disabled (Beta)', true, 'material', 'pbr_off', 'PBR map conversion disabled'],
    ['Model has no custom elements/cubes to convert', false, 'model', 'model_on', 'Model has no custom elements or cubes'],
  ] as const)('preserves the cause of %s without unrelated options', (reason, enableGuiConversion, category, option, message) => {
    const observation = observeZeroConversion([asset(reason)], { ...options, enableGuiConversion });
    const ctx = { ...zero, observation };
    const data = buildQuickSnapshotPayload(ctx, env);
    expect(data.asset_category).toBe(category);
    expect(data.related_option).toBe(option);
    expect(data.error_message).toBe(message);
    expect(data.error_step).toBeTruthy();
    expect(JSON.stringify(data)).not.toContain('PRIVATE_TOKEN');
    expect(formatQuickReportText(ctx, env, quickLabels)).toContain(message);
    expect(formatDiagnosticSummary(ctx)).toContain(message);
  });

  it('keeps one actionable sample independent of ZIP order and ignores unobserved details', () => {
    const first = asset('Unsupported or unmapped file', 'assets/private/textures/entity/test.png');
    const failure = asset('Invalid or corrupt leaf texture');
    const decoy = { ...asset('TGA decode failed'), status: 'converted' } as const;
    const observation = observeZeroConversion([first, failure, decoy], options);
    expect(observeZeroConversion([decoy, failure, first], options)).toEqual(observation);
    expect(buildQuickSnapshotPayload({ ...zero, observation }, env).asset_category).toBe('block');
    expect(buildQuickSnapshotPayload({ ...sampleCtx, observation }, env).asset_category).toBeUndefined();
    expect(buildQuickSnapshotPayload({ ...zero, observation: observeZeroConversion([first], options) }, env))
      .toMatchObject({ asset_category: 'entity_texture', error_step: 'mapping' });
  });

  it.each([privateValue, 'TGA decode failed: ' + privateValue, 'GUI conversion disabled\n' + privateValue,
    'Unmapped 1.20.2+ GUI sprite for this Bedrock target' + privateValue,
    'constructor', '__proto__', 'toString', 'Invalid archive'])('drops unfamiliar text %s including suffixes', reason => {
    const ctx = { ...zero, observation: observeZeroConversion([asset(reason)], options) };
    expect(buildQuickSnapshotPayload(ctx, env).error_message).toBe('unknown');
    const forged = { ...zero, observation: { code: reason, enabled: privateValue, category: privateValue } } as unknown as LastConversion;
    const tainted = { os: privateValue, browser: privateValue } as unknown as typeof env;
    for (const entry of [ctx, forged]) {
      const body = buildQuickSnapshotPayload(entry, tainted);
      expect(body).toMatchObject({ error_message: 'unknown', os: 'unknown', browser: 'unknown' });
      expect(JSON.stringify([body, formatQuickReportText(entry, tainted, quickLabels)])).not.toContain('PRIVATE_TOKEN');
    }
  });

  it('refuses option conflicts, forged scope and unknown worker fields', () => {
    const observation = observeZeroConversion([asset('GUI conversion disabled')], options)!;
    expect(buildQuickSnapshotPayload({ ...zero, observation: { ...observation, enabled: true } }, env))
      .toMatchObject({ error_message: 'unknown' });
    expect(buildQuickSnapshotPayload({ ...zero, observation: { ...observation, enabled: undefined } }, env))
      .toMatchObject({ related_option: 'unknown' });
    const spoof = { ...sampleCtx, detail: 'runtime_error', workerFailure: '__proto__',
      readFailure: 'java_metadata', observation } as unknown as LastConversion;
    expect(buildQuickSnapshotPayload(spoof, env).error_message).toBe('unknown');
    expect(buildQuickSnapshotPayload(spoof, env)).not.toHaveProperty('related_option');
    const unsafe = { ...zero, stage: privateValue, referenceVersion: privateValue } as unknown as LastConversion;
    expect(buildQuickSnapshotPayload(unsafe, env).stage).toBe('unknown');
    expect(formatQuickReportText(unsafe, env, quickLabels)).not.toContain('PRIVATE_TOKEN');
    expect(reportContextForEntry({ ...unsafe, reportEntry: 'conversion' }, 'conversion')).toBeNull();
  });

  it('classifies only known directory roles and never guesses from a basename or an ambiguous mix', () => {
    const from = (path: string) => asset('Unsupported or unmapped file', path);
    const item = from('assets/mod/textures/item/SECRET_MARKER.png');
    const block = from('assets/mod/textures/block/SECRET_MARKER.png');
    for (const [items, expected] of [
      [[item], 'item'], [[block], 'block'], [[block, item], 'unknown'], [[item, block], 'unknown'],
      [[from('SECRET_MARKER/assets/private/textures/gui/item.png')], 'unknown'],
    ] as [ConversionResult[], string][]) {
      const data = buildQuickSnapshotPayload({ ...zero, observation: observeZeroConversion(items, options) }, env);
      expect(data.asset_category).toBe(expected);
      expect(JSON.stringify(data)).not.toContain('SECRET_MARKER');
    }
  });

  it('does not mistake a file read error with the same number for a ZIP error', () => {
    const error = Object.assign(new Error(privateValue), { code: 14 });
    const file = { name: privateValue, size: 17 };
    const ctx = capturePreflightRejection(file, 'corrupt_or_unreadable', 'unknown', error, 'file');
    expect(buildQuickSnapshotPayload(ctx, env)).toMatchObject({ error_step: 'file_read', error_message: 'unknown' });
  });

  it('does not use exception text or trust a compression method in the message', () => {
    const ctx = (err: unknown) => capturePreflightRejection({ name: privateValue, size: 17 }, 'corrupt_or_unreadable', 'unknown', err, 'zip');
    const fake = new Error('unknown compression type 12 ' + privateValue);
    expect(buildQuickSnapshotPayload(ctx(fake), env).error_message).toBe('unknown');
    const known = Object.assign(fake, { code: 14 });
    const data = buildQuickSnapshotPayload(ctx(known), env);
    expect(data).toMatchObject({ error_step: 'zip_read', error_message: 'Unsupported ZIP compression method' });
    expect(JSON.stringify(data)).not.toContain('PRIVATE_TOKEN');
    const dom = capturePreflightRejection({ name: privateValue, size: 17 }, 'corrupt_or_unreadable', 'unknown',
      new DOMException(privateValue, 'NotReadableError'), 'file');
    expect(buildQuickSnapshotPayload(dom, env).error_message).toBe('Browser could not read the selected file');
    expect(formatQuickReportText(dom, env, quickLabels)).not.toContain('PRIVATE_TOKEN');
  });
});
