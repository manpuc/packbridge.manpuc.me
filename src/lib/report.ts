import { getErrorNameForAnalytics, getExtClass, getZeroConversionReasonForAnalytics, isAnalyticsErrorName, isAnalyticsErrorSite, type PackLoadBand } from './analytics';
import type { Language } from './i18n/config';
import { APP_VERSION, getReportStrings } from './i18n/report';
import type { ZeroConversionReason } from './pack/types';
import { observeReadFailure, technicalFields, type DiagnosticEvidence } from './report-diagnostics';
import { BEDROCK_VERSIONS, JAVA_VERSIONS } from './pack/versions';

export const REPORT_PREVIEW = import.meta.env.DEV || import.meta.env.PB_REPORT_PREVIEW === true;
const REPORT_ENDPOINT = import.meta.env.PB_REPORT_PREVIEW === true ? null : 'https://formspree.io/f/moejyrpk';

export type ReportKind = 'conversion' | 'ui' | 'other';
export type ReportEdition = '' | 'java' | 'bedrock';
export type QuickEdition = 'java' | 'bedrock' | 'unknown' | 'unselected';
export type DerivedDirection =
  | 'java-to-bedrock'
  | 'bedrock-to-java'
  | 'java-to-java'
  | 'bedrock-to-bedrock';

export type SourceBasis =
  | 'manual'
  | 'format_candidate'
  | 'minimum'
  | 'user_correction'
  | 'unknown';

export type DiagStage = 'preview' | 'convert' | 'complete';

export type DiagReason =
  | 'unsupported_extension'
  | 'too_many_files'
  | 'too_many_entries'
  | 'uncompressed_too_large'
  | 'compression_ratio'
  | 'corrupt_or_unreadable'
  | 'invalid_pack'
  | 'unsupported_version'
  | 'zero_converted'
  | 'worker_load'
  | 'conversion_error'
  | 'partial_warning';

export type DiagDetail =
  | 'extension_check'
  | 'entry_cap'
  | 'file_cap'
  | 'size_cap'
  | 'ratio_cap'
  | 'zip_parse'
  | 'pack_validation'
  | 'version_unsupported'
  | 'zero_output'
  | 'worker_init'
  | 'memory_limit'
  | 'models_uv'
  | 'runtime_error'
  | 'skipped_or_warned';

export type SizeBand = '<10 MiB' | '10-50 MiB' | '50-100 MiB' | '>100 MiB' | 'unknown';
export type CountBand = '<=100' | '101-500' | '501-2000' | '2001-25000' | '>=25001' | '>=30001' | 'unknown';
// The wire value 'target' means non-directory files read from the input ZIP, before layer selection.
export type CountKind = 'scanned' | 'target' | 'unknown';

export type BrowserCategory = 'chromium' | 'webkit' | 'firefox' | 'other' | 'unknown';
export type OsCategory = 'android' | 'ios' | 'desktop' | 'other' | 'unknown';

export interface CoarseEnv {
  browser: BrowserCategory;
  os: OsCategory;
}

export type ReportAutoKey = 'diag' | 'version' | 'env' | 'rawLog' | 'file';

export type ReportContextSource =
  | 'conversion_error'
  | 'zero_converted'
  | 'limit_rejected'
  | 'archive_invalid'
  | 'conversion_warning';

/**
 * Frozen diagnostic snapshot captured at rejection / error / completion time.
 * Shared across Quick Report and Full Report (short-lived per-tab sessionStorage only).
 */
export interface LastConversion extends DiagnosticEvidence {
  attemptId: string;
  stage: DiagStage;
  reason: DiagReason;
  detail: DiagDetail;
  // Optional for snapshots saved by earlier versions. Never store a raw exception here.
  zeroConversionReason?: ZeroConversionReason;
  candidateCountBand?: ReturnType<typeof getCandidateCountBand>;
  packValidationCode?: ReturnType<typeof getPackValidationCode>;
  extClass?: ReturnType<typeof getExtClass>;
  sizeBand: SizeBand;
  countBand: CountBand;
  packLoad?: PackLoadBand;
  countKind: CountKind;
  source?: ReportContextSource;
  sourceEdition?: ReportEdition;
  sourceVersion?: string;
  targetEdition?: ReportEdition;
  targetVersion?: string;
  declaredFormat?: string;
  declaredMinimum?: string;
  sourceBasis?: SourceBasis;
  referenceVersion?: string;
  /** Optional legacy/display fields kept only for explicit full-report opt-in */
  direction: string;
  fileName: string;
  fileSize: number;
  log: string;
}

export interface ReportDraft {
  kind: ReportKind;
  summary: string;
  expected: string;
  steps: string;
  contact: string;
  sourceEdition: ReportEdition;
  sourceVersion: string;
  targetEdition: ReportEdition;
  targetVersion: string;
  sourceBasis?: SourceBasis;
  declaredFormat?: string;
  declaredMinimum?: string;
  referenceVersion?: string;
}

// A valid selection (including a clean conversion) can prefill a normal
// report without manufacturing an error, file name or raw log.
export type ReportSelection = { source: 'selection' } & Pick<ReportDraft,
  'sourceEdition' | 'sourceVersion' | 'targetEdition' | 'targetVersion' |
  'sourceBasis' | 'declaredFormat' | 'declaredMinimum' | 'referenceVersion'>;

// An unlisted minimum may have a reference schema without an exact source.
// Clearing or editing the version also clears this evidence in ReportForm.
export function hasSourceEvidence(draft: Pick<ReportDraft, 'sourceEdition' | 'sourceVersion' | 'sourceBasis' | 'declaredMinimum'>): boolean {
  return Boolean(draft.sourceEdition && (draft.sourceVersion ||
    (draft.sourceEdition === 'bedrock' && draft.sourceBasis === 'minimum' && draft.declaredMinimum)));
}

export type ReportSubmitState =
  | 'ready'
  | 'pending'
  | 'confirmed'
  | 'ack_unconfirmed'
  | 'unknown'
  | 'rejected'
  | 'invalidated';

export type MockSubmitMode =
  | 'off'
  | 'confirmed'
  | 'ack_unconfirmed'
  | 'unknown'
  | 'rejected'
  | 'pending'
  | 'invalidated';

export type ReportSubmitOutcome =
  | { status: 'ack_unconfirmed'; reason: 'unverified_ack' }
  | { status: 'unknown'; reason: 'timeout' | 'network' | 'ambiguous_response' }
  | {
      status: 'rejected';
      reason: 'offline' | 'validation' | 'rate_limited' | 'http_rejected' | 'preview';
      retryAfterSec?: number;
      field?: string;
    };

export type CreditNameValidationError =
  | 'empty'
  | 'too_long'
  | 'whitespace'
  | 'control_or_bidi'
  | 'contact'
  | 'url'
  | 'markup';

export type CreditNameValidationResult =
  | { valid: true }
  | { valid: false; reason: CreditNameValidationError };

export interface QuickReportLabels {
  diag: string;
  source: string;
  target: string;
  direction: string;
  basis: string;
  declared: string;
  reference: string;
  sizeCount: string;
  version: string;
  env: string;
  excluded: string;
  excludedVal: string;
  unselectedText: string;
  unknownText: string;
  editionJavaLong: string;
  editionBedrockLong: string;
  basisLabels: Record<SourceBasis, string>;
}

export interface ReportFormatLabels {
  kind: string;
  kindLabel: string;
  summary: string;
  expected: string;
  steps: string;
  contact: string;
  anonymousValue: string;
  sourceLabel: string;
  targetLabel: string;
  directionLabel: string;
  basisLabel: string;
  declaredLabel: string;
  referenceLabel: string;
  unselectedText: string;
  editionJavaLong: string;
  editionBedrockLong: string;
  basisLabels: Record<SourceBasis, string>;
  fieldDiag: string;
  fieldRawLog: string;
  fieldFile: string;
  fieldEnv: string;
  fieldVersion: string;
}

export const REPORT_LOG_SUBMIT_LIMIT = 3000;
export const REPORT_SUBMIT_TIMEOUT_MS = 15000;
export const CREDIT_NAME_MAX_CHARS = 24;

const MIB = 1024 * 1024;

const VALID_STAGES = new Set<DiagStage>(['preview', 'convert', 'complete']);
const VALID_REASONS = new Set<DiagReason>([
  'unsupported_extension',
  'too_many_files',
  'too_many_entries',
  'uncompressed_too_large',
  'compression_ratio',
  'corrupt_or_unreadable',
  'invalid_pack',
  'unsupported_version',
  'zero_converted',
  'worker_load',
  'conversion_error',
  'partial_warning',
]);
const VALID_DETAILS = new Set<DiagDetail>([
  'extension_check',
  'entry_cap',
  'file_cap',
  'size_cap',
  'ratio_cap',
  'zip_parse',
  'pack_validation',
  'version_unsupported',
  'zero_output',
  'worker_init',
  'memory_limit',
  'models_uv',
  'runtime_error',
  'skipped_or_warned',
]);

export function createAttemptId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `att-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Generates a mock non-public verification receipt for DEV preview confirmation.
 */
export function generateMockReceiptId(): string {
  const part = Math.random().toString(36).slice(2, 6).toUpperCase();
  const part2 = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PB-MOCK-${part}-${part2}`;
}

export function deriveDirection(
  sourceEdition?: ReportEdition,
  targetEdition?: ReportEdition
): DerivedDirection | undefined {
  if (
    (sourceEdition === 'java' || sourceEdition === 'bedrock') &&
    (targetEdition === 'java' || targetEdition === 'bedrock')
  ) {
    return `${sourceEdition}-to-${targetEdition}`;
  }
  return undefined;
}

export function getSizeBand(bytes?: number | null): SizeBand {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return 'unknown';
  if (bytes < 10 * MIB) return '<10 MiB';
  if (bytes < 50 * MIB) return '10-50 MiB';
  if (bytes <= 100 * MIB) return '50-100 MiB';
  return '>100 MiB';
}

export function getCountBand(count?: number | null, lowerBound = false): CountBand {
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) return 'unknown';
  if (count >= 25001) return '>=25001';
  if (lowerBound) return 'unknown';
  if (count <= 100) return '<=100';
  if (count <= 500) return '101-500';
  if (count <= 2000) return '501-2000';
  return '2001-25000';
}

const VALIDATION_CODES = [
  'INVALID_PACK', 'INVALID_PACK_JAVA', 'INVALID_PACK_BEDROCK', 'INVALID_PACK_EDITION',
  'INVALID_PACK_MULTIPLE', 'UNSUPPORTED_PACK_VERSION',
] as const;

export function getPackValidationCode(value: unknown) {
  return VALIDATION_CODES.find(code => code === value);
}

export function getCandidateCountBand(value: unknown) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return 'unknown';
  if (value === 0) return '0';
  const band = getCountBand(value);
  return band === '<=100' ? '1-100' : band;
}

const preflightDetails = {
  unsupported_extension: 'extension_check',
  too_many_files: 'file_cap',
  too_many_entries: 'entry_cap',
  uncompressed_too_large: 'size_cap',
  compression_ratio: 'ratio_cap',
  unsupported_version: 'version_unsupported',
  invalid_pack: 'pack_validation',
  corrupt_or_unreadable: 'zip_parse',
} as const satisfies Partial<Record<DiagReason, DiagDetail>>;

// Freeze only what is known before validation. A stopped scan gives a lower
// bound on entries seen, never an exact file count or inferred edition.
export function capturePreflightRejection(
  file: Pick<File, 'name' | 'size'>,
  reason: keyof typeof preflightDetails,
  packLoad: PackLoadBand,
  failure?: unknown,
  readStage: 'file' | 'zip' | 'pack' = 'pack',
): LastConversion {
  const detail = preflightDetails[reason];
  const limit = detail === 'file_cap' || detail === 'entry_cap' || detail === 'size_cap' || detail === 'ratio_cap';
  const countBand = detail === 'entry_cap' ? '>=30001' : detail === 'file_cap' ? '>=25001' : 'unknown';
  return {
    attemptId: createAttemptId(),
    source: limit ? 'limit_rejected' : 'archive_invalid',
    stage: 'preview', packLoad, reason, detail, countBand,
    extClass: reason === 'unsupported_extension' ? getExtClass(file.name) : undefined,
    readFailure: observeReadFailure(failure, readStage),
    ...(failure !== undefined ? { errorName: getErrorNameForAnalytics(failure), errorSite: 'preflight_rejection' as const } : {}),
    packValidationCode: readStage !== 'file' && (reason === 'invalid_pack' || reason === 'unsupported_version')
      ? getPackValidationCode(failure instanceof Error ? failure.message : failure) : undefined,
    countKind: countBand === 'unknown' ? 'unknown' : 'scanned',
    sizeBand: getSizeBand(file.size),
    direction: '', sourceEdition: '', sourceVersion: '', targetEdition: '', targetVersion: '',
    fileName: file.name, fileSize: file.size,
    log: `[REJECT] preview / ${reason} / ${detail}`,
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 KB';
  if (bytes < MIB) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / MIB).toFixed(2)} MB`;
}

/**
 * Coarse environment categories only (browser engine & OS class).
 * Never outputs raw User-Agent strings, device models, or screen dimensions.
 */
export function getCoarseEnv(userAgent?: string): CoarseEnv {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (!ua) return { browser: 'unknown', os: 'unknown' };

  let os: OsCategory = 'other';
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && /Mobile/i.test(ua))) {
    os = 'ios';
  } else if (/Android/i.test(ua)) {
    os = 'android';
  } else if (/Windows|Mac OS X|Macintosh|Linux|CrOS/i.test(ua)) {
    os = 'desktop';
  }

  let browser: BrowserCategory = 'other';
  if (/Firefox\/|FxiOS\//i.test(ua)) {
    browser = 'firefox';
  } else if (/Edg\/|Chrome\/|CriOS\/|Chromium\/|OPR\//i.test(ua)) {
    browser = 'chromium';
  } else if (/Safari\//i.test(ua) && !/Chrome\/|Chromium\//i.test(ua)) {
    browser = 'webkit';
  }

  return { browser, os };
}

export function formatCoarseEnv(env: CoarseEnv): string {
  return `${env.os} / ${env.browser}`;
}

export function getVersionOptions(edition: ReportEdition): { id: string; name: string }[] {
  if (edition === 'java') return JAVA_VERSIONS.map((v) => ({ id: v.id, name: v.name }));
  if (edition === 'bedrock') return BEDROCK_VERSIONS.map((v) => ({ id: v.id, name: v.name }));
  return [];
}

export function isKnownVersionId(edition: ReportEdition, versionId: string | undefined): boolean {
  if (!edition || !versionId) return false;
  return getVersionOptions(edition).some((v) => v.id === versionId);
}

export function formatEditionVersion(
  edition: ReportEdition | undefined,
  versionId: string | undefined,
  labels: { editionJavaLong: string; editionBedrockLong: string; fallback: string }
): string {
  if (!edition) return labels.fallback;
  const edName = edition === 'java' ? labels.editionJavaLong : labels.editionBedrockLong;
  if (!versionId) return edName;
  const found = getVersionOptions(edition).find((v) => v.id === versionId);
  return `${edName} / ${found ? found.name : versionId}`;
}

/**
 * Validates sessionStorage snapshot so corrupted or stale data is never reused.
 */
export function isValidLastConversion(raw: unknown): raw is LastConversion {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.attemptId !== 'string' || !obj.attemptId.trim()) return false;
  if (!VALID_STAGES.has(obj.stage as DiagStage)) return false;
  if (!VALID_REASONS.has(obj.reason as DiagReason)) return false;
  if (!VALID_DETAILS.has(obj.detail as DiagDetail)) return false;
  if (
    obj.sourceEdition !== undefined &&
    obj.sourceEdition !== '' &&
    obj.sourceEdition !== 'java' &&
    obj.sourceEdition !== 'bedrock'
  ) {
    return false;
  }
  if (
    obj.targetEdition !== undefined &&
    obj.targetEdition !== '' &&
    obj.targetEdition !== 'java' &&
    obj.targetEdition !== 'bedrock'
  ) {
    return false;
  }
  if (typeof obj.fileName !== 'string' || typeof obj.log !== 'string' || obj.log.length > 101_000 ||
      typeof obj.fileSize !== 'number' || !Number.isSafeInteger(obj.fileSize) || obj.fileSize < 0 ||
      typeof obj.direction !== 'string') return false;
  if (!['<10 MiB', '10-50 MiB', '50-100 MiB', '>100 MiB', 'unknown'].includes(obj.sizeBand as string) ||
      !['<=100', '101-500', '501-2000', '2001-25000', '>=25001', '>=30001', 'unknown'].includes(obj.countBand as string) ||
      !['scanned', 'target', 'unknown'].includes(obj.countKind as string)) return false;
  if (obj.packLoad !== undefined && !['large', 'standard', 'unknown'].includes(obj.packLoad as string)) return false;
  if (obj.errorName !== undefined && !isAnalyticsErrorName(obj.errorName)) return false;
  if (obj.errorSite !== undefined && !isAnalyticsErrorSite(obj.errorSite)) return false;
  return validVersionFields(obj);
}

export function isValidReportSelection(raw: unknown): raw is ReportSelection {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return obj.source === 'selection' &&
    (obj.sourceEdition === 'java' || obj.sourceEdition === 'bedrock') &&
    (obj.targetEdition === 'java' || obj.targetEdition === 'bedrock') &&
    typeof obj.sourceVersion === 'string' && typeof obj.targetVersion === 'string' &&
    obj.targetVersion !== '' && validVersionFields(obj);
}

// Only an explicit report link carries diagnostics. A selected or completed
// conversion can still prefill the editable version fields on ordinary entry.
export function reportContextForEntry(raw: unknown, from: string | null): LastConversion | ReportSelection | null {
  if (isValidReportSelection(raw)) return raw;
  if (!isValidLastConversion(raw)) return null;
  if ((from === 'conversion' || from === 'limit') && 'reportEntry' in raw && raw.reportEntry === from) return raw;
  if (raw.source !== 'conversion_warning' || raw.stage !== 'complete') return null;
  const { sourceEdition, sourceVersion, targetEdition, targetVersion, sourceBasis,
    declaredFormat, declaredMinimum, referenceVersion } = raw;
  const selection = { source: 'selection', sourceEdition, sourceVersion, targetEdition, targetVersion,
    sourceBasis, declaredFormat, declaredMinimum, referenceVersion };
  return isValidReportSelection(selection) ? selection : null;
}

function validVersionFields(obj: Record<string, unknown>): boolean {
  if (obj.sourceBasis !== undefined &&
      !['manual', 'minimum', 'format_candidate', 'user_correction', 'unknown'].includes(obj.sourceBasis as string)) return false;
  if (obj.declaredFormat !== undefined && (obj.sourceEdition !== 'java' ||
      typeof obj.declaredFormat !== 'string' || !/^\d{1,9}(?:-\d{1,9})?$/.test(obj.declaredFormat))) return false;
  if (obj.declaredMinimum !== undefined && (obj.sourceEdition !== 'bedrock' ||
      typeof obj.declaredMinimum !== 'string' || !/^\d{1,9}\.\d{1,9}\.\d{1,9}$/.test(obj.declaredMinimum))) return false;
  for (const [edition, id] of [[obj.sourceEdition, obj.sourceVersion], [obj.targetEdition, obj.targetVersion],
    [obj.sourceEdition, obj.referenceVersion]]) {
    if (id !== undefined && id !== '' &&
        (typeof id !== 'string' || !isKnownVersionId(edition as ReportEdition, id))) return false;
  }
  return true;
}

/**
 * Validates optional post-receipt contributor display name (1..24 chars).
 * Rejects leading/trailing/control/bidi whitespace, contacts, URLs, and markup.
 */
export function validateCreditDisplayName(raw: string): CreditNameValidationResult {
  if (!raw || raw.length === 0) {
    return { valid: false, reason: 'empty' };
  }
  // Control characters (ASCII C0/DEL + C1) and Unicode bidi control characters
  if (/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069\u200E\u200F\u061C]/.test(raw)) {
    return { valid: false, reason: 'control_or_bidi' };
  }
  // Disallow whitespace-only, leading/trailing spaces, or consecutive spaces
  if (/^\s|\s$|\s{2,}/.test(raw)) {
    return { valid: false, reason: 'whitespace' };
  }
  if (Array.from(raw).length > CREDIT_NAME_MAX_CHARS) {
    return { valid: false, reason: 'too_long' };
  }
  // Reject HTML / Markdown markup delimiters
  if (/[<>[\]`\\]/.test(raw)) {
    return { valid: false, reason: 'markup' };
  }
  // Reject contact patterns (email or phone-like digit sequences) before domain/URL check
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(raw) || /\+?\d[\d\s\-().]{6,}\d/.test(raw)) {
    return { valid: false, reason: 'contact' };
  }
  // Reject URLs and domain-like strings
  if (/(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|net|org|jp|cn|io|gg|me|dev|app|xyz|co|info|tv)\b)/i.test(raw)) {
    return { valid: false, reason: 'url' };
  }
  return { valid: true };
}

/**
 * Masks local file paths and email-like strings before truncation so raw user paths
 * are never leaked even when the user explicitly opts in to raw diagnostic logs.
 */
export function maskLogForReport(log: string, limit = REPORT_LOG_SUBMIT_LIMIT): string {
  const masked = log
    .replace(/[A-Za-z]:\\[^\s"'`]+/g, '[path]')
    .replace(/\/(?:Users|home|var|tmp|mnt)\/[^\s"'`]+/g, '[path]')
    .replace(/\S+/g, word => word.includes('@') ? '[redacted-email]' : word);
  return truncateLogForPayload(masked, limit);
}

export function truncateLogForPayload(log: string, limit = REPORT_LOG_SUBMIT_LIMIT): string {
  if (log.length <= limit) return log;
  const head = log.slice(0, Math.floor(limit * 0.6));
  const tail = log.slice(-Math.floor(limit * 0.33));
  const omitted = log.length - head.length - tail.length;
  return `${head}\n\n... [omitted ${omitted} chars of ${log.length}] ...\n\n${tail}`;
}

// Whitelist again at the report boundary: a snapshot can be restored from sessionStorage.
// Only attach details that belong to this failure, never arbitrary keys or error messages.
function diagnosticFields(ctx: LastConversion, lang: Language) {
  return { ...reasonFields(ctx, lang), ...technicalFields(ctx) };
}

function reasonFields(ctx: LastConversion, lang: Language): Record<string, string> {
  const text = getReportStrings(lang);
  if (ctx.stage === 'convert' && ctx.reason === 'zero_converted' && ctx.detail === 'zero_output') {
    const reason = getZeroConversionReasonForAnalytics(ctx.zeroConversionReason);
    const band = ['0', '1-100', '101-500', '501-2000', '2001-25000', '>=25001']
      .find(value => value === ctx.candidateCountBand);
    return { zero_converted_reason: reason, candidate_count_band: band ?? 'unknown', error_hint: text[`hint_${reason}`] };
  }
  if (ctx.stage === 'preview' && ctx.reason === 'unsupported_extension' && ctx.detail === 'extension_check') {
    const ext = ['rar', 'jar', '7z', 'folder_or_none', 'other'].find(value => value === ctx.extClass);
    return { ext_class: ext ?? 'unknown', error_hint: text.hint_UNSUPPORTED_EXTENSION };
  }
  if ((ctx.stage === 'preview' || ctx.stage === 'convert') &&
      ((ctx.reason === 'invalid_pack' && ctx.detail === 'pack_validation') ||
       (ctx.reason === 'unsupported_version' && ctx.detail === 'version_unsupported'))) {
    const code = getPackValidationCode(ctx.packValidationCode);
    const compatible = code && (code === 'UNSUPPORTED_PACK_VERSION') === (ctx.reason === 'unsupported_version');
    const key = compatible ? code : 'UNKNOWN';
    return { pack_validation_code: key, error_hint: text[`hint_${key}`] };
  }
  return {};
}

export function formatReportLoad(ctx: LastConversion, lang: Language): string {
  const text = getReportStrings(lang);
  if (!isValidLastConversion(ctx)) return text.countKindUnknown;
  const kind = ctx.countKind === 'target' ? text.countKindTarget
    : ctx.countKind === 'scanned' ? text.countKindScanned : text.countKindUnknown;
  return `${ctx.sizeBand} / ${ctx.countBand} (${kind}) · ${ctx.packLoad ?? 'unknown'}`;
}

export function formatDiagnosticSummary(ctx: LastConversion, lang: Language = 'en'): string {
  if (!isValidLastConversion(ctx)) return 'unknown';
  const extra = diagnosticFields(ctx, lang);
  const text = getReportStrings(lang);
  const code = extra.zero_converted_reason ?? extra.ext_class ?? extra.pack_validation_code;
  const count = extra.candidate_count_band;
  const sample = [extra.error_step, extra.asset_category, extra.related_option].filter(Boolean).join(' / ');
  return [
    `${ctx.stage} / ${ctx.reason} / ${ctx.detail}`, code, extra.error_hint,
    count && `${text.hint_CANDIDATES}: ${count}`,
    sample && `${text.hint_EXAMPLE}: ${sample}`, extra.error_message,
  ].filter(Boolean).join(' · ');
}

/**
 * Builds the exact frozen payload for Quick Report.
 * Strictly excludes name, email, free text, pack binary, fileName, real path,
 * raw logs, stack traces, device identifiers, full UA, and IP.
 */
export function buildQuickSnapshotPayload(
  ctx: LastConversion,
  env: CoarseEnv,
  lang: Language = 'en'
): Record<string, string> {
  if (!isValidLastConversion(ctx)) {
    return { report_mode: 'quick_anonymous', app_version: APP_VERSION, stage: 'unknown', reason: 'unknown', detail: 'unknown' };
  }
  const srcEd: QuickEdition = ctx.sourceEdition ? ctx.sourceEdition : 'unknown';
  const dstEd: QuickEdition = ctx.targetEdition
    ? ctx.targetEdition
    : ctx.stage === 'preview'
      ? 'unselected'
      : 'unknown';
  const dir = deriveDirection(ctx.sourceEdition, ctx.targetEdition) ?? 'unknown';

  const payload: Record<string, string> = {
    report_mode: 'quick_anonymous',
    app_version: APP_VERSION,
    stage: ctx.stage,
    reason: ctx.reason,
    detail: ctx.detail,
    ...diagnosticFields(ctx, lang),
    source_edition: srcEd,
    target_edition: dstEd,
    direction: dir,
    size_band: ctx.sizeBand || 'unknown',
    count_band: ctx.countBand || 'unknown',
    count_kind: ctx.countKind || 'unknown',
    browser: ['chromium', 'webkit', 'firefox', 'other'].find(v => v === env.browser) ?? 'unknown',
    os: ['android', 'ios', 'desktop', 'other'].find(v => v === env.os) ?? 'unknown',
  };

  if (ctx.sourceVersion) payload.source_version = ctx.sourceVersion;
  if (ctx.targetVersion) payload.target_version = ctx.targetVersion;
  if (ctx.packLoad) payload.pack_load = ctx.packLoad;
  if (ctx.sourceBasis) payload.source_basis = ctx.sourceBasis;
  // A range or arbitrary manifest minimum could fingerprint an otherwise anonymous pack.
  if (ctx.declaredFormat && JAVA_VERSIONS.some(v => String(v.packFormat) === ctx.declaredFormat)) {
    payload.declared_format = ctx.declaredFormat;
  }
  if (ctx.declaredMinimum && BEDROCK_VERSIONS.some(v => v.minEngineVersion.join('.') === ctx.declaredMinimum)) {
    payload.declared_minimum = ctx.declaredMinimum;
  }
  if (ctx.referenceVersion) payload.reference_version = ctx.referenceVersion;

  return payload;
}

/**
 * Formats Quick Report text for inspection, copy, and .txt export from the same frozen snapshot.
 */
export function formatQuickReportText(
  ctx: LastConversion,
  env: CoarseEnv,
  labels: QuickReportLabels,
  lang: Language = 'en'
): string {
  const payload = buildQuickSnapshotPayload(ctx, env, lang);
  if (payload.stage === 'unknown') return labels.unknownText;
  const srcFallback = labels.unknownText;
  const dstFallback = ctx.stage === 'preview' ? labels.unselectedText : labels.unknownText;

  const srcText = formatEditionVersion(ctx.sourceEdition, ctx.sourceVersion, {
    editionJavaLong: labels.editionJavaLong,
    editionBedrockLong: labels.editionBedrockLong,
    fallback: srcFallback,
  });
  const dstText = formatEditionVersion(ctx.targetEdition, ctx.targetVersion, {
    editionJavaLong: labels.editionJavaLong,
    editionBedrockLong: labels.editionBedrockLong,
    fallback: dstFallback,
  });
  const dir = deriveDirection(ctx.sourceEdition, ctx.targetEdition) ?? 'unknown';
  const diagTriple = formatDiagnosticSummary(ctx, lang);

  const lines: string[] = [
    `# PackBridge Quick Report (v${APP_VERSION})`,
    `${labels.diag}: ${diagTriple}`,
    `${labels.source}: ${srcText}`,
    `${labels.target}: ${dstText}`,
    `${labels.direction}: ${dir}`,
  ];

  if (ctx.sourceBasis) {
    lines.push(`${labels.basis}: ${labels.basisLabels[ctx.sourceBasis]} (${ctx.sourceBasis})`);
  }
  if (payload.declared_format) {
    lines.push(`${labels.declared}: JE pack_format ${payload.declared_format}`);
  }
  if (payload.declared_minimum) {
    lines.push(`${labels.declared}: BE min_engine_version ${payload.declared_minimum}`);
  }
  if (ctx.referenceVersion) {
    lines.push(`${labels.reference}: ${ctx.referenceVersion}`);
  }

  lines.push(`${labels.sizeCount}: ${formatReportLoad(ctx, lang)}`);
  lines.push(`${labels.version}: v${APP_VERSION}`);
  lines.push(`${labels.env}: ${payload.os} / ${payload.browser}`);
  lines.push(`${labels.excluded}: ${labels.excludedVal}`);

  return lines.join('\n');
}

/**
 * Builds the Full Report submission payload.
 * Omits all unselected optional keys; never fabricates dummy emails or unselected values.
 */
export function buildFullReportPayload(
  draft: ReportDraft,
  ctx: LastConversion | null,
  env: CoarseEnv,
  include: Record<ReportAutoKey, boolean>,
  kindLabel: string,
  lang: Language = 'en'
): Record<string, string> {
  if (ctx && !isValidLastConversion(ctx)) ctx = null;
  const payload: Record<string, string> = {
    report_mode: 'detailed',
    type: kindLabel,
    summary: draft.summary.trim(),
  };

  if (draft.expected.trim()) payload.expected = draft.expected.trim();
  if (draft.steps.trim()) payload.steps = draft.steps.trim();
  if (draft.contact.trim()) payload.contact = draft.contact.trim();

  if (draft.sourceEdition) payload.source_edition = draft.sourceEdition;
  if (draft.sourceEdition && draft.sourceVersion) payload.source_version = draft.sourceVersion;
  if (draft.targetEdition) payload.target_edition = draft.targetEdition;
  if (draft.targetEdition && draft.targetVersion) payload.target_version = draft.targetVersion;

  const dir = deriveDirection(draft.sourceEdition, draft.targetEdition);
  if (dir) payload.direction = dir;

  // Preserve basis / declared / reference ONLY when source is still set and not overwritten with blank
  if (hasSourceEvidence(draft) && draft.sourceBasis) {
    payload.source_basis = draft.sourceBasis;
  }
  if (draft.sourceEdition === 'java' && draft.sourceVersion && draft.declaredFormat && draft.sourceBasis !== 'user_correction') {
    payload.declared_format = draft.declaredFormat;
  }
  if (draft.sourceEdition === 'bedrock' && hasSourceEvidence(draft) && draft.declaredMinimum && draft.sourceBasis !== 'user_correction') {
    payload.declared_minimum = draft.declaredMinimum;
  }
  if (hasSourceEvidence(draft) && draft.referenceVersion && draft.sourceBasis !== 'user_correction') {
    payload.reference_version = draft.referenceVersion;
  }

  if (include.version) payload.app_version = APP_VERSION;
  if (include.env) {
    payload.browser = env.browser;
    payload.os = env.os;
  }
  if (ctx && include.diag) {
    payload.stage = ctx.stage;
    payload.reason = ctx.reason;
    payload.detail = ctx.detail;
    Object.assign(payload, diagnosticFields(ctx, lang));
    payload.size_band = ctx.sizeBand;
    payload.count_band = ctx.countBand;
    payload.count_kind = ctx.countKind;
    if (ctx.packLoad) payload.pack_load = ctx.packLoad;
  }
  if (ctx && include.file && ctx.fileName) {
    payload.file_info = `${ctx.fileName} (${formatFileSize(ctx.fileSize)})`;
  }
  if (ctx && include.rawLog && ctx.log) {
    payload.log = maskLogForReport(ctx.log);
  }

  return payload;
}

/**
 * Builds the plain-text full report shared by copy, .txt export, and preview.
 * Mirrors buildFullReportPayload so the user inspects the exact data to be sent.
 */
export function formatFullReportText(
  draft: ReportDraft,
  ctx: LastConversion | null,
  env: CoarseEnv,
  include: Record<ReportAutoKey, boolean>,
  labels: ReportFormatLabels,
  lang: Language = 'en'
): string {
  if (ctx && !isValidLastConversion(ctx)) ctx = null;
  const lines: string[] = [`# PackBridge Report${include.version ? ` (v${APP_VERSION})` : ''}`];
  lines.push(`${labels.kind}: ${labels.kindLabel}`);

  if (draft.sourceEdition) {
    lines.push(
      `${labels.sourceLabel}: ${formatEditionVersion(draft.sourceEdition, draft.sourceVersion, {
        editionJavaLong: labels.editionJavaLong,
        editionBedrockLong: labels.editionBedrockLong,
        fallback: labels.unselectedText,
      })}`
    );
  }
  if (draft.targetEdition) {
    lines.push(
      `${labels.targetLabel}: ${formatEditionVersion(draft.targetEdition, draft.targetVersion, {
        editionJavaLong: labels.editionJavaLong,
        editionBedrockLong: labels.editionBedrockLong,
        fallback: labels.unselectedText,
      })}`
    );
  }
  const dir = deriveDirection(draft.sourceEdition, draft.targetEdition);
  if (dir) {
    lines.push(`${labels.directionLabel}: ${dir}`);
  }
  if (hasSourceEvidence(draft) && draft.sourceBasis) {
    lines.push(`${labels.basisLabel}: ${labels.basisLabels[draft.sourceBasis]} (${draft.sourceBasis})`);
  }
  if (draft.sourceEdition === 'java' && draft.sourceVersion && draft.declaredFormat && draft.sourceBasis !== 'user_correction') {
    lines.push(`${labels.declaredLabel}: JE pack_format ${draft.declaredFormat}`);
  }
  if (draft.sourceEdition === 'bedrock' && hasSourceEvidence(draft) && draft.declaredMinimum && draft.sourceBasis !== 'user_correction') {
    lines.push(`${labels.declaredLabel}: BE min_engine_version ${draft.declaredMinimum}`);
  }
  if (hasSourceEvidence(draft) && draft.referenceVersion && draft.sourceBasis !== 'user_correction') {
    lines.push(`${labels.referenceLabel}: ${draft.referenceVersion}`);
  }

  if (draft.summary.trim()) {
    lines.push(`\n## ${labels.summary}\n${draft.summary.trim()}`);
  }
  if (draft.expected.trim()) {
    lines.push(`\n## ${labels.expected}\n${draft.expected.trim()}`);
  }
  if (draft.steps.trim()) {
    lines.push(`\n## ${labels.steps}\n${draft.steps.trim()}`);
  }

  if (draft.contact.trim()) {
    lines.push(`\n## ${labels.contact}\n${draft.contact.trim()}`);
  } else {
    lines.push(`\n## ${labels.contact}\n${labels.anonymousValue}`);
  }

  const metaLines: string[] = [];
  if (include.version) metaLines.push(`- ${labels.fieldVersion}: v${APP_VERSION}`);
  if (include.env) metaLines.push(`- ${labels.fieldEnv}: ${formatCoarseEnv(env)}`);
  if (ctx && include.diag) {
    metaLines.push(`- ${labels.fieldDiag}: ${formatDiagnosticSummary(ctx, lang)} (${formatReportLoad(ctx, lang)})`);
  }
  if (ctx && include.file && ctx.fileName) {
    metaLines.push(`- ${labels.fieldFile}: ${ctx.fileName} (${formatFileSize(ctx.fileSize)})`);
  }
  if (metaLines.length > 0) {
    lines.push(`\n## Diagnostics & Environment\n${metaLines.join('\n')}`);
  }

  if (ctx && include.rawLog && ctx.log) {
    lines.push(`\n## ${labels.fieldRawLog}\n${maskLogForReport(ctx.log)}`);
  }

  return lines.join('\n');
}

// RFC 9110 §§ 10.2.3 and 5.6.7. Normalize both obsolete HTTP dates to IMF-fixdate
// before parsing. Date.parse alone also accepts local dates and fractional numbers.
export function retryAfterSeconds(header: string | null, now = Date.now()): number | undefined {
  const value = header?.trim();
  if (!value) return undefined;
  if (/^\d+$/.test(value)) {
    const delay = Number(value);
    return Number.isSafeInteger(now + delay * 1000) ? delay : undefined;
  }

  let canonical = value;
  const old = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday), (\d{2})-([A-Z][a-z]{2})-(\d{2}) (\d{2}:\d{2}:\d{2}) GMT$/.exec(value);
  const ascii = /^([A-Z][a-z]{2}) ([A-Z][a-z]{2}) ( \d|\d{2}) (\d{2}:\d{2}:\d{2}) (\d{4})$/.exec(value);
  if (old) {
    const [, day, date, month, yy, time] = old;
    const limit = new Date(now);
    limit.setUTCFullYear(limit.getUTCFullYear() + 50);
    let year = Math.floor(limit.getUTCFullYear() / 100) * 100 + Number(yy);
    if (Date.parse(`${date} ${month} ${year} ${time} GMT`) > limit.getTime()) year -= 100;
    canonical = `${day.slice(0, 3)}, ${date} ${month} ${year} ${time} GMT`;
  } else if (ascii) {
    const [, day, month, date, time, year] = ascii;
    canonical = `${day}, ${date.replace(' ', '0')} ${month} ${year} ${time} GMT`;
  }
  const deadline = new Date(canonical);
  if (!Number.isFinite(deadline.getTime()) || deadline.toUTCString() !== canonical) return undefined;
  return Math.max(0, Math.ceil((deadline.getTime() - now) / 1000));
}

export interface SubmitReportOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  isOnline?: () => boolean;
}

// Formspree does not give us a verified, durable receipt. No automatic retries
// or custom tracking/idempotency headers. A repeated manual POST can duplicate.
export async function submitReportOnce(
  payload: Record<string, string>,
  {
    timeoutMs = REPORT_SUBMIT_TIMEOUT_MS,
    fetchImpl = fetch,
    isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine),
  }: SubmitReportOptions = {}
): Promise<ReportSubmitOutcome> {
  // Strip the real destination from Preview even if a caller bypasses the mock UI.
  if (!REPORT_ENDPOINT) return { status: 'rejected', reason: 'preview' };
  if (!isOnline()) {
    return { status: 'rejected', reason: 'offline' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
    const res = await fetchImpl(REPORT_ENDPOINT, {
      redirect: 'error',
      credentials: 'omit',
      referrerPolicy: 'strict-origin',
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (res.ok) {
      const body = await res.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body) ||
          body.ok === false || body.success === false || body.error || body.errors?.length || body.spam) {
        return { status: 'unknown', reason: 'ambiguous_response' };
      }
      return { status: 'ack_unconfirmed', reason: 'unverified_ack' };
    }

    if (res.status >= 400 && res.status < 500 && res.status !== 408) {
      const reason = res.status === 429 ? 'rate_limited'
        : res.status === 422 || res.status === 400 ? 'validation' : 'http_rejected';
      return { status: 'rejected', reason, retryAfterSec: retryAfterSeconds(res.headers.get('Retry-After')) };
    }

    return { status: 'unknown', reason: 'ambiguous_response' };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { status: 'unknown', reason: 'timeout' };
    }
    return { status: 'unknown', reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}
