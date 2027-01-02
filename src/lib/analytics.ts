import type {
  ConversionDirection,
  PackReport,
  WorkerAttempt,
  WorkerCrashReason,
  WorkerErrorFileCategory,
  WorkerRecoveryStatus,
  WorkerRetryStatus,
  ZeroConversionReason,
} from './pack/types';

/**
 * Umami Window Object Declaration
 */
declare global {
  interface Window {
    umami?: {
      track: (
        eventName: string,
        eventData?: Record<string, string | number | boolean>
      ) => void;
    };
  }
}

/**
 * 厳格なイベント定義（禁忌データを排除したホワイトリスト型）
 */
export type PackLoadBand = 'standard' | 'large' | 'unknown';

export type AnalyticsErrorName =
  | 'TypeError' | 'RangeError' | 'ReferenceError' | 'SyntaxError' | 'URIError' | 'EvalError'
  | `DOMException:${string}`
  | 'ErrorEvent' | 'WorkerError' | 'UnknownError' | 'NoErrorObject' | 'OtherError';

export type AnalyticsErrorSite =
  | 'worker_catch' | 'worker_onerror' | 'worker_onmessageerror'
  | 'worker_startup' | 'worker_post_message' | 'convert_catch' | 'zero_converted' | 'preflight_rejection';

const ERROR_SITES: readonly AnalyticsErrorSite[] = [
  'worker_catch', 'worker_onerror', 'worker_onmessageerror',
  'worker_startup', 'worker_post_message', 'convert_catch', 'zero_converted', 'preflight_rejection',
];

const PLAIN_ERROR_NAMES = ['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError', 'EvalError'] as const;

// DOMException names are a fixed WebIDL set; anything else is rounded to Other.
const DOM_EXCEPTION_NAMES = [
  'AbortError', 'ConstraintError', 'DataCloneError', 'DataError', 'EncodingError',
  'InvalidAccessError', 'InvalidStateError', 'NotAllowedError', 'NotFoundError',
  'NotReadableError', 'NotSupportedError', 'OperationError', 'QuotaExceededError',
  'ReadOnlyError', 'SecurityError', 'TimeoutError', 'TransactionInactiveError',
  'UnknownError', 'VersionError',
] as const;

export function isAnalyticsErrorName(value: unknown): value is AnalyticsErrorName {
  if (typeof value !== 'string') return false;
  if ((PLAIN_ERROR_NAMES as readonly string[]).includes(value)) return true;
  if (['ErrorEvent', 'WorkerError', 'UnknownError', 'NoErrorObject', 'OtherError'].includes(value)) return true;
  if (value.startsWith('DOMException:')) {
    const name = value.slice('DOMException:'.length);
    return name === 'Other' || (DOM_EXCEPTION_NAMES as readonly string[]).includes(name);
  }
  return false;
}

export function isAnalyticsErrorSite(value: unknown): value is AnalyticsErrorSite {
  return typeof value === 'string' && (ERROR_SITES as readonly string[]).includes(value);
}

/**
 * Allowlisted error class name only. A falsy throw becomes NoErrorObject so a
 * swallowed exception is distinguishable from an unclassified one.
 */
export function getErrorNameForAnalytics(err: unknown): AnalyticsErrorName {
  if (!err) return 'NoErrorObject';
  if (typeof ErrorEvent !== 'undefined' && err instanceof ErrorEvent) return 'ErrorEvent';
  if (typeof DOMException !== 'undefined' && err instanceof DOMException) {
    return `DOMException:${(DOM_EXCEPTION_NAMES as readonly string[]).includes(err.name) ? err.name : 'Other'}`;
  }
  const name = err instanceof Error ? err.name
    : (typeof err === 'object' && 'name' in err && typeof (err as { name?: unknown }).name === 'string'
      ? (err as { name: string }).name : undefined);
  if (name && isAnalyticsErrorName(name)) return name;
  if (name === 'Error' || name === undefined) {
    return hasWorkerDiagnostics(err) ? 'WorkerError' : 'UnknownError';
  }
  return 'OtherError';
}

/**
 * Fixed failure-site code. Prefers the site recorded where the error was
 * caught; falls back to the worker crash reason, then the caller's site.
 */
export function getErrorSiteForAnalytics(err: unknown, fallback: AnalyticsErrorSite): AnalyticsErrorSite {
  if (err && typeof err === 'object' && 'errorSiteForAnalytics' in err) {
    const site = (err as { errorSiteForAnalytics?: unknown }).errorSiteForAnalytics;
    if (isAnalyticsErrorSite(site)) return site;
  }
  switch (getWorkerDiagnosticsCrashReason(err)) {
    case 'WORKER_RUNTIME_ERROR': return 'worker_onerror';
    case 'WORKER_MESSAGE_ERROR': return 'worker_onmessageerror';
    case 'WORKER_STARTUP_FAILED': return 'worker_startup';
    default: return fallback;
  }
}
export type AnalyticsEventMap = {
  file_selected: {
    format: 'zip' | 'mcpack';
    size_tier: '<10MB' | '10-50MB' | '50-100MB' | '>100MB';
    input_method: 'drop' | 'file_picker';
  };
  file_abandoned: {
    pack_load?: PackLoadBand;
    reason: 'manual_reset';
    has_warning: boolean;
  };
  conversion_start: {
    pack_load?: PackLoadBand;
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    source_java_version?: string;
    source_bedrock_version?: string;
    detection: 'auto_detected' | 'manual_changed';
    opt_gui: boolean;
    opt_audio_reencode: boolean;
    user_type: 'first_time' | 'repeat';
    usage_tier: '1st' | '2-5th' | '6-10th' | '11th+';
    ui_lang: string;
    worker_file: string;
  };
  conversion_success: {
    pack_load?: PackLoadBand;
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    source_java_version?: string;
    source_bedrock_version?: string;
    duration_tier: '<5s' | '5-15s' | '15-30s' | '30-60s' | '>60s';
    file_count_tier: '<100' | '100-500' | '500-2000' | '>2000';
    has_audio: boolean;
    has_animations: boolean;
    opt_audio_reencode: boolean;
    skip_reason_top: 'NONE' | 'NO_MAPPING' | 'UNSUPPORTED_FORMAT';
    worker_file: string;
    worker_attempt: WorkerAttempt;
  };
  conversion_failed: {
    pack_load?: PackLoadBand;
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    source_java_version?: string;
    source_bedrock_version?: string;
    error_category: 'INVALID_ARCHIVE' | 'INVALID_PACK' | 'OUT_OF_MEMORY' | 'WORKER_CRASH' | 'FFMPEG_ERROR' | 'ZERO_CONVERTED' | 'UNKNOWN';
    error_message: string;
    // Allowlisted error class name and fixed failure site only. Never a
    // free-form message, filename, path, URL, or stack trace.
    error_name: AnalyticsErrorName;
    error_site: AnalyticsErrorSite;
    opt_audio_reencode: boolean;
    size_tier: '<10MB' | '10-50MB' | '50-100MB' | '>100MB';
    zero_converted_reason?: ZeroConversionReason;
    // Zero-conversion diagnostics (counts and detected format only).
    input_file_count?: number;
    convertible_candidate_count?: number;
    detected_pack_format?: number;
    // Worker-failure diagnostics (only present when the conversion worker itself failed).
    // Fixed allowlisted identifiers and enums only — full URLs, paths, and raw filenames are never sent.
    worker_crash_reason?: WorkerCrashReason;
    worker_event_kind?: 'error_event' | 'plain_event';
    worker_file: string;
    worker_error_file?: WorkerErrorFileCategory;
    worker_phase?: 'startup' | 'converting';
    worker_attempt?: WorkerAttempt;
  };
  worker_retry_started: {
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    source_java_version?: string;
    source_bedrock_version?: string;
    worker_retry: WorkerRetryStatus;
    worker_file: string;
    worker_attempt: 2;
  };
  worker_retry_recovered: {
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    source_java_version?: string;
    source_bedrock_version?: string;
    worker_recovery: WorkerRecoveryStatus;
    worker_file: string;
    worker_attempt: 2;
  };
  pack_download: {
    format: 'zip' | 'mcpack';
    direction: string;
  };
  report_click: {
    source: 'error_banner' | 'report_summary' | 'footer';
  };
  file_rejected: {
    pack_load?: PackLoadBand;
    stage: 'extension_check' | 'archive_parse' | 'pack_validation' | 'safety_limit';
    reason:
    | 'unsupported_extension'
    | 'corrupt_or_unreadable'
    | 'invalid_pack'
    | 'unsupported_version'
    | 'compression_ratio'
    | 'too_many_files'
    | 'too_many_entries'
    | 'uncompressed_too_large'
    | 'empty_drop';
    ext_class: 'rar' | 'jar' | '7z' | 'folder_or_none' | 'other';
    input_method: 'drop' | 'file_picker';
    size_tier?: '<10MB' | '10-50MB' | '50-100MB' | '>100MB';
  };
  open_external_browser: {
    browser: 'line' | 'other';
    trigger: 'notice_sheet';
  };
};

/**
 * 拡張子から安全な分類カテゴリへ丸める（生の拡張子やファイル名は送信しない）
 */
export function getExtClass(fileName?: string): 'rar' | 'jar' | '7z' | 'folder_or_none' | 'other' {
  if (!fileName) return 'folder_or_none';
  const lastDot = fileName.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === fileName.length - 1) {
    return 'folder_or_none';
  }
  const ext = fileName.slice(lastDot + 1).toLowerCase();
  if (ext === 'rar') return 'rar';
  if (ext === 'jar') return 'jar';
  if (ext === '7z') return '7z';
  return 'other';
}

export function getZeroConversionReasonForAnalytics(reason: unknown): ZeroConversionReason {
  switch (reason) {
    case 'UNSUPPORTED_TARGET':
    case 'FORMAT_OR_DECODE_FAILED':
    case 'NO_CONVERTIBLE_ASSETS':
      return reason;
    default:
      return 'MIXED_OR_UNKNOWN';
  }
}

export function getZeroConversionMetricsForAnalytics(report: {
  totalFiles?: unknown;
  convertibleCandidateCount?: unknown;
  detectedPackFormat?: unknown;
}): {
  input_file_count?: number;
  convertible_candidate_count?: number;
  detected_pack_format?: number;
} {
  const count = (value: unknown): number | undefined =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
  const packFormat = count(report.detectedPackFormat);
  return {
    input_file_count: count(report.totalFiles),
    convertible_candidate_count: count(report.convertibleCandidateCount),
    detected_pack_format: packFormat !== undefined && packFormat > 0 ? packFormat : undefined,
  };
}

const SAFE_WORKER_FILE_RE = /^converter\.worker(?:[.-][A-Za-z0-9_-]{1,32})?\.(?:js|mjs|ts)$/;

export function getWorkerFileForAnalytics(value: unknown): string | undefined {
  return typeof value === 'string' && SAFE_WORKER_FILE_RE.test(value) ? value : undefined;
}

export function getWorkerErrorFileForAnalytics(value: unknown): WorkerErrorFileCategory | undefined {
  switch (value) {
    case 'worker_script':
    case 'app_asset':
    case 'other_script':
      return value;
    default:
      return undefined;
  }
}

export function getWorkerAttemptForAnalytics(value: unknown): WorkerAttempt | undefined {
  return value === 1 || value === 2 ? value : undefined;
}

export function getWorkerCrashReasonForAnalytics(reason: unknown): WorkerCrashReason | undefined {
  switch (reason) {
    case 'WORKER_STARTUP_FAILED':
    case 'WORKER_RUNTIME_ERROR':
    case 'WORKER_MESSAGE_ERROR':
      return reason;
    default:
      return undefined;
  }
}

export function getWorkerRetryForAnalytics(retry: unknown): WorkerRetryStatus | undefined {
  return retry === 'WORKER_RETRY_STARTED' ? retry : undefined;
}

export function getWorkerRecoveryForAnalytics(recovery: unknown): WorkerRecoveryStatus | undefined {
  return recovery === 'WORKER_RETRY_RECOVERED' ? recovery : undefined;
}

/**
 * 安全なUmamiイベント送信ラッパー
 */
export function trackEvent<E extends keyof AnalyticsEventMap>(
  name: E,
  props: AnalyticsEventMap[E]
): void {
  if (typeof window === 'undefined') return;

  try {
    if (window.umami && typeof window.umami.track === 'function') {
      const cleanProps: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(props)) {
        if (v !== undefined) {
          cleanProps[k] = v as string | number | boolean;
        }
      }
      window.umami.track(name, cleanProps);
    }
  } catch (err) {
    // 広告ブロッカーやオフライン時も例外を握りつぶしてユーザー体験を阻害しない
    console.debug('[Umami Analytics] Failed to track:', err);
  }
}

/**
 * ファイルサイズの階級（バケット）化
 */
export function getSizeTier(bytes: number): '<10MB' | '10-50MB' | '50-100MB' | '>100MB' {
  const mb = bytes / (1024 * 1024);
  if (mb < 10) return '<10MB';
  if (mb < 50) return '10-50MB';
  if (mb < 100) return '50-100MB';
  return '>100MB';
}

/**
 * 処理時間の階級（バケット）化
 */
export function getDurationTier(ms: number): '<5s' | '5-15s' | '15-30s' | '30-60s' | '>60s' {
  const sec = ms / 1000;
  if (sec < 5) return '<5s';
  if (sec < 15) return '5-15s';
  if (sec < 30) return '15-30s';
  if (sec < 60) return '30-60s';
  return '>60s';
}

/**
 * ファイル総数の階級化
 */
export function getFileCountTier(count: number): '<100' | '100-500' | '500-2000' | '>2000' {
  if (count < 100) return '<100';
  if (count < 500) return '100-500';
  if (count < 2000) return '500-2000';
  return '>2000';
}

/**
 * LocalStorageを使用した匿名変換回数管理（UUID不保持）
 */
const STORAGE_KEY_CONVERSION_COUNT = 'pb_anon_conversion_count';

export function getLocalConversionCount(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = localStorage.getItem(STORAGE_KEY_CONVERSION_COUNT);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

export function incrementLocalConversionCount(): number {
  if (typeof window === 'undefined') return 1;
  try {
    const current = getLocalConversionCount();
    const next = current + 1;
    localStorage.setItem(STORAGE_KEY_CONVERSION_COUNT, String(next));
    return next;
  } catch {
    return 1;
  }
}

export function getUsageTier(count: number): '1st' | '2-5th' | '6-10th' | '11th+' {
  if (count <= 1) return '1st';
  if (count <= 5) return '2-5th';
  if (count <= 10) return '6-10th';
  return '11th+';
}

function hasWorkerDiagnostics(err: unknown): boolean {
  if (!err || typeof err !== 'object' || !('workerDiagnostics' in err)) return false;
  const diag = (err as { workerDiagnostics?: unknown }).workerDiagnostics;
  return Boolean(diag && typeof diag === 'object');
}

function getWorkerDiagnosticsCrashReason(err: unknown): WorkerCrashReason | undefined {
  if (!err || typeof err !== 'object' || !('workerDiagnostics' in err)) return undefined;
  const diag = (err as { workerDiagnostics?: unknown }).workerDiagnostics;
  if (!diag || typeof diag !== 'object' || !('worker_crash_reason' in diag)) return undefined;
  return getWorkerCrashReasonForAnalytics((diag as { worker_crash_reason?: unknown }).worker_crash_reason);
}

/**
 * Worker診断付き失敗では固定コードのみを返し、生メッセージやマスク済み文は送信しない。
 * それ以外も固定分類に限定し、例外文や入力パスは送らない。
 */
export function getConversionErrorMessageForAnalytics(err: unknown): string {
  const workerCrashReason = getWorkerDiagnosticsCrashReason(err);
  if (workerCrashReason) {
    return workerCrashReason;
  }
  if (hasWorkerDiagnostics(err)) {
    return 'WORKER_ERROR';
  }
  // Free-form exceptions may contain personal data even after redaction.
  const category = categorizeError(err);
  if (category === 'INVALID_PACK' && err instanceof Error) return err.message.toUpperCase();
  return category;
}

/**
 * エラーの抽象化（生メッセージやスタックトレースは送信しない）
 */
export function categorizeError(err: unknown): 'INVALID_ARCHIVE' | 'INVALID_PACK' | 'OUT_OF_MEMORY' | 'WORKER_CRASH' | 'FFMPEG_ERROR' | 'UNKNOWN' {
  if (!err) return 'UNKNOWN';
  const str = String(err instanceof Error ? err.message : err).toLowerCase();

  if (/^(?:invalid_pack(?:_java|_bedrock|_edition|_multiple)?|unsupported_pack_version)$/.test(str)) return 'INVALID_PACK';
  if (str.includes('ffmpeg') || str.includes('audio') || str.includes('sound')) {
    return 'FFMPEG_ERROR';
  }
  if (str.includes('memory') || str.includes('heap') || str.includes('oom') || str.includes('allocation')) {
    return 'OUT_OF_MEMORY';
  }
  if (
    str.includes('worker') ||
    str.includes('terminated') ||
    getWorkerDiagnosticsCrashReason(err) !== undefined
  ) {
    return 'WORKER_CRASH';
  }
  if (str.includes('zip') || str.includes('archive') || str.includes('corrupt') || str.includes('end of data') || str.includes('format') || str.includes('offset is out of bounds')) {
    return 'INVALID_ARCHIVE';
  }
  return 'UNKNOWN';
}

const KNOWN_FILE_EXT_PATTERN =
  'zip|mcpack|mcaddon|mcworld|mctemplate|png|tga|jpg|jpeg|webp|ogg|fsb|wav|mp3|json|mcmeta|lang|properties|jem|jpm|fsh|vsh|glsl|txt|js|mjs|ts|map|wasm|ttf|otf|rar|7z|jar';

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * エラーメッセージからファイル名・パス・URL・個人情報を除去し、先頭200文字に制限する
 */
export function sanitizeErrorMessage(err: unknown, sensitiveFileName?: string): string {
  if (!err) return 'unknown';

  let raw = '';
  if (err instanceof Error) {
    raw = err.name && err.name !== 'Error' ? `${err.name}: ${err.message}` : err.message;
  } else if (typeof ErrorEvent !== 'undefined' && err instanceof ErrorEvent) {
    raw = `ErrorEvent: ${err.message || 'worker error'}`;
  } else if (
    typeof err === 'object' &&
    'message' in err &&
    typeof (err as { message?: unknown }).message === 'string'
  ) {
    raw = (err as { message: string }).message || String(err);
  } else {
    raw = String(err);
  }

  // 1行目のみを採用してスタックトレース混入と制御文字を防止
  let line = (raw.split(/\r?\n/)[0] ?? '').replace(/[\x00-\x1F\x7F]/g, ' ');

  if (sensitiveFileName && sensitiveFileName.trim()) {
    const trimmed = sensitiveFileName.trim();
    const base = trimmed.split(/[/\\]/).pop() ?? trimmed;
    const variants = new Set<string>([trimmed, encodeURIComponent(trimmed), base, encodeURIComponent(base)]);
    const lastDot = base.lastIndexOf('.');
    if (lastDot >= 3) {
      const stem = base.slice(0, lastDot);
      variants.add(stem);
      variants.add(encodeURIComponent(stem));
    }
    for (const variant of [...variants].sort((a, b) => b.length - a.length)) {
      if (variant) {
        line = line.replace(new RegExp(escapeRegExp(variant), 'gi'), '[file]');
      }
    }
  }

  const sanitized = line
    // V8 JSON.parse の抜粋文字列
    .replace(/,\s*"[^\r\n]+\s+is not valid JSON/gi, ', "[json]" is not valid JSON')
    // URL (http/https/ws/ftp/file/extension/blob/filesystem/data)
    .replace(/\b(?:https?|wss?|ftp|file|chrome-extension|moz-extension|safari-web-extension|safari-extension):\/\/[^\s)'"`<>]+/gi, '[url]')
    .replace(/\b(?:blob|filesystem|data):[^\s)'"`<>]+/gi, '[url]')
    // メールアドレス
    .replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, '[email]')
    // UUID
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[uuid]')
    // IPv4 (4オクテットのみ; 1.21.4 のような3部バージョン番号とは衝突しない)
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[ip]')
    // Bearer トークンおよび機密クエリ/パラメータ
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\b(token|apikey|api_key|secret|password|auth|signature|sig)=([^\s&)'"`<>]+)/gi, '$1=[redacted]')
    // クォートされた絶対パス（UNC / Windowsドライブ / POSIX、空白・非ASCII対応）
    .replace(/(['"`])(?:[a-zA-Z]:[\\/]|\\\\|\/)[^'"`\r\n]+\1/g, '$1[path]$1')
    // クォートされた相対パス（/ または \ を含む）
    .replace(/(['"`])[^'"`\r\n]*[\\/][^'"`\r\n]+\1/g, '$1[path]$1')
    // クォートされた拡張子付きファイル名（空白・非ASCII対応）
    .replace(new RegExp(`(['"\`])[^'"\`\\r\\n]+\\.(?:${KNOWN_FILE_EXT_PATTERN})\\1`, 'gi'), '$1[file]$1')
    // 残りのクォートされた自由文字列（2文字以上、既存プレースホルダは保持）
    .replace(/(['"`])(?!\[(?:file|path|url|email|uuid|ip|json|redacted|text)\]\1)[^'"`\r\n]{2,}\1/g, '$1[text]$1')
    // UNCパス (\\server\share...)
    .replace(/\\\\[^\s:'"`<>|]+/g, '[path]')
    // Windowsドライブパス (C:\... or C:/...)
    .replace(/\b[a-zA-Z]:[\\/][^\s:'"`<>|]+/g, '[path]')
    // バックスラッシュを含むファイルパス (Users\Alice\file)
    .replace(/(?:\\|[^\s/\\:'"`<>|(),[\]]+\\)[^\s:'"`<>|(),[\]]+/g, '[path]')
    // スラッシュを含むファイルパス（非ASCII対応: /assets/... or 日本語/石.png）
    .replace(/(?:\/|[^\s/\\:'"`<>|(),[\]]+\/)[^\s:'"`<>|(),[\]]+/g, '[path]')
    // 拡張子付きの単独ファイル名（非ASCII先頭も検出、バージョン番号等は除外）
    .replace(
      new RegExp(`(?<![a-zA-Z0-9_.-])[^\\s/\\\\:'"\`<>|()]+\\.(?:${KNOWN_FILE_EXT_PATTERN})(?![a-zA-Z0-9_])`, 'gi'),
      '[file]'
    )
    // 残りの非ASCII文字列（パス・ファイル名マスク後に適用）
    .replace(/[^\x20-\x7E]+/g, '[text]')
    .replace(/\s+/g, ' ')
    .trim();

  return (sanitized || 'unknown').slice(0, 200);
}

/**
 * レポートから主要なスキップ原因および構成要素を安全に抽出
 */
export function analyzeReportSafety(report: PackReport) {
  let hasAudio = false;
  let hasAnimations = false;
  let noMappingCount = 0;
  let unsupportedFormatCount = 0;

  const isAnimMcmeta = (p: string) =>
    p.endsWith('.png.mcmeta') &&
    !p.includes('/gui/') &&
    !p.includes('/misc/') &&
    !p.includes('/villager/');

  for (const item of report.details) {
    const fn = (item.filename || '').toLowerCase();
    const out = (item.outputPath || '').toLowerCase();
    if (fn.endsWith('.ogg') || fn.endsWith('.fsb') || fn.endsWith('.wav') || fn.endsWith('.mp3') || fn.includes('sound')) {
      hasAudio = true;
    }
    if (isAnimMcmeta(fn) || isAnimMcmeta(out) || fn.includes('flipbook_textures.json') || fn.includes('animation') || fn.includes('anim_')) {
      hasAnimations = true;
    }

    if (item.status === 'skipped') {
      const reason = (item.reason || '').toLowerCase();
      if (reason.includes('mapping') || reason.includes('unmapped') || reason.includes('not found') || reason.includes('unknown')) {
        noMappingCount++;
      } else {
        unsupportedFormatCount++;
      }
    }
  }

  let skipReasonTop: 'NONE' | 'NO_MAPPING' | 'UNSUPPORTED_FORMAT' = 'NONE';
  if (report.skippedCount > 0) {
    skipReasonTop = noMappingCount >= unsupportedFormatCount ? 'NO_MAPPING' : 'UNSUPPORTED_FORMAT';
  }

  return {
    hasAudio,
    hasAnimations,
    skipReasonTop,
  };
}
