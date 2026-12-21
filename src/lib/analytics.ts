import type { ConversionDirection, PackReport, WorkerCrashReason, WorkerRecoveryStatus, ZeroConversionReason } from './pack/types';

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
export type AnalyticsEventMap = {
  file_selected: {
    format: 'zip' | 'mcpack';
    size_tier: '<10MB' | '10-50MB' | '50-100MB' | '>100MB';
    input_method: 'drop' | 'file_picker';
  };
  file_abandoned: {
    reason: 'manual_reset' | 'page_unload';
    has_warning: boolean;
  };
  conversion_start: {
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    detection: 'auto_detected' | 'manual_changed';
    opt_gui: boolean;
    opt_audio_reencode: boolean;
    user_type: 'first_time' | 'repeat';
    usage_tier: '1st' | '2-5th' | '6-10th' | '11th+';
    ui_lang: string;
  };
  conversion_success: {
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    duration_tier: '<5s' | '5-15s' | '15-30s' | '30-60s' | '>60s';
    file_count_tier: '<100' | '100-500' | '500-2000' | '>2000';
    has_audio: boolean;
    has_animations: boolean;
    opt_audio_reencode: boolean;
    skip_reason_top: 'NONE' | 'NO_MAPPING' | 'UNSUPPORTED_FORMAT';
    worker_recovery?: WorkerRecoveryStatus;
    worker_file?: string;
  };
  conversion_failed: {
    direction: ConversionDirection;
    java_version: string;
    bedrock_version: string;
    error_category: 'INVALID_ARCHIVE' | 'OUT_OF_MEMORY' | 'WORKER_CRASH' | 'FFMPEG_ERROR' | 'ZERO_CONVERTED' | 'UNKNOWN';
    error_message: string;
    opt_audio_reencode: boolean;
    size_tier: '<10MB' | '10-50MB' | '50-100MB' | '>100MB';
    zero_converted_reason?: ZeroConversionReason;
    // Zero-conversion diagnostics (counts and detected format only).
    input_file_count?: number;
    convertible_candidate_count?: number;
    detected_pack_format?: number;
    // Worker-failure diagnostics (only present when the conversion worker itself failed).
    // Basenames only — full URLs and paths are never sent.
    worker_crash_reason?: WorkerCrashReason;
    worker_recovery?: WorkerRecoveryStatus;
    worker_event_kind?: 'error_event' | 'plain_event';
    worker_file?: string;
    worker_error_file?: string;
    worker_phase?: 'startup' | 'converting';
  };
  pack_download: {
    format: 'zip' | 'mcpack';
    direction: string;
  };
  report_click: {
    source: 'error_banner' | 'report_summary' | 'footer';
  };
  upload_interact: {
    action: 'picker_open' | 'drag_enter';
    ui_lang: string;
  };
  file_rejected: {
    stage: 'extension_check' | 'archive_parse' | 'safety_limit';
    reason:
    | 'unsupported_extension'
    | 'corrupt_or_unreadable'
    | 'too_many_files'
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

export function getWorkerCrashReasonForAnalytics(
  reason: unknown,
  errorCategory?: AnalyticsEventMap['conversion_failed']['error_category']
): WorkerCrashReason | undefined {
  switch (reason) {
    case 'WORKER_STARTUP_FAILED':
    case 'WORKER_RUNTIME_ERROR':
    case 'WORKER_MESSAGE_ERROR':
      return reason;
    default:
      return errorCategory === 'WORKER_CRASH' ? 'WORKER_RUNTIME_ERROR' : undefined;
  }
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

function getWorkerDiagnosticsCrashReason(err: unknown): WorkerCrashReason | undefined {
  if (!err || typeof err !== 'object' || !('workerDiagnostics' in err)) return undefined;
  const diag = (err as { workerDiagnostics?: unknown }).workerDiagnostics;
  if (!diag || typeof diag !== 'object' || !('worker_crash_reason' in diag)) return undefined;
  return getWorkerCrashReasonForAnalytics((diag as { worker_crash_reason?: unknown }).worker_crash_reason);
}

/**
 * エラーの抽象化（生メッセージやスタックトレースは送信しない）
 */
export function categorizeError(err: unknown): 'INVALID_ARCHIVE' | 'OUT_OF_MEMORY' | 'WORKER_CRASH' | 'FFMPEG_ERROR' | 'UNKNOWN' {
  if (!err) return 'UNKNOWN';
  const str = String(err instanceof Error ? err.message : err).toLowerCase();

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
  'zip|mcpack|png|tga|ogg|fsb|wav|mp3|json|mcmeta|lang|properties|jem|jpm|fsh|vsh|glsl|txt|js|mjs|wasm|rar|7z|jar';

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

  // 1行目のみを採用してスタックトレース混入を防止
  let line = raw.split(/\r?\n/)[0] ?? '';

  if (sensitiveFileName && sensitiveFileName.trim()) {
    line = line.replace(new RegExp(escapeRegExp(sensitiveFileName.trim()), 'gi'), '[file]');
  }

  const sanitized = line
    // URL (http/https/blob/file)
    .replace(/\b(?:https?|blob|file):\/\/[^\s)'"`<>]+/gi, '[url]')
    // メールアドレス
    .replace(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, '[email]')
    // クォートされた絶対パス（空白・非ASCII対応）
    .replace(/(['"`])(?:[a-zA-Z]:[\\/]|\/)[^'"`\r\n]+\1/g, '$1[path]$1')
    // クォートされた拡張子付きファイル名・相対パス（空白・非ASCII対応）
    .replace(new RegExp(`(['"\`])[^'"\`\\r\\n]+\\.(?:${KNOWN_FILE_EXT_PATTERN})\\1`, 'gi'), '$1[file]$1')
    // Windowsドライブパス (C:\... or C:/...)
    .replace(/\b[a-zA-Z]:[\\/][^\s:'"`<>|]+/g, '[path]')
    // スラッシュを含むファイルパス（非ASCII対応: /assets/... or 日本語/石.png）
    .replace(/(?:\/|[^\s/\\:'"`<>|(),[\]]+\/)[^\s:'"`<>|(),[\]]+/g, '[path]')
    // 拡張子付きの単独ファイル名（非ASCII先頭も検出、バージョン番号等は除外）
    .replace(
      new RegExp(`(?<![a-zA-Z0-9_.-])[^\\s/\\\\:'"\`<>|()]+\\.(?:${KNOWN_FILE_EXT_PATTERN})(?![a-zA-Z0-9_])`, 'gi'),
      '[file]'
    )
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
