import { isAnalyticsErrorName, type AnalyticsErrorSite } from '../analytics';
import { isReadFailure, PackReadError } from './read-failure';
import type {
  PackReport,
  ConversionOptions,
  WorkerAttempt,
  WorkerCrashReason,
  WorkerErrorFileCategory,
  WorkerRecoveryStatus,
  WorkerRetryStatus,
} from './types';
// Bundled worker entry URL (Vite emits the hashed converter.worker chunk for this import).
import converterWorkerUrl from './converter.worker.ts?worker&url';

export type { WorkerAttempt, WorkerCrashReason, WorkerErrorFileCategory, WorkerRecoveryStatus, WorkerRetryStatus };

const SAFE_WORKER_FILE_RE = /^converter\.worker(?:[.-][A-Za-z0-9_-]{1,32})?\.(?:js|mjs|ts)$/;

function isSafeWorkerFile(name: string): boolean {
  return SAFE_WORKER_FILE_RE.test(name);
}

function baseName(urlOrPath: string): string | undefined {
  const name = urlOrPath.split(/[?#]/)[0].split(/[/\\]/).pop();
  return name || undefined;
}

export const WORKER_FILE: string = (() => {
  const name = baseName(converterWorkerUrl);
  return name && isSafeWorkerFile(name) ? name : 'unknown';
})();

function classifyWorkerErrorFile(
  filename: string | undefined,
  workerFile: string
): WorkerErrorFileCategory | undefined {
  if (!filename || !filename.trim()) return undefined;
  const name = baseName(filename);
  if (name && (name === workerFile || isSafeWorkerFile(name))) {
    return 'worker_script';
  }
  const origin =
    typeof globalThis !== 'undefined' &&
    globalThis.location?.origin &&
    globalThis.location.origin !== 'null'
      ? globalThis.location.origin
      : undefined;
  try {
    if (origin) {
      const parsed = new URL(filename, origin);
      if (parsed.origin === origin && /^\/(?:_astro|ffmpeg)\//.test(parsed.pathname)) {
        return 'app_asset';
      }
    } else if (/^\/(?:_astro|ffmpeg)\//.test(filename.split(/[?#]/)[0])) {
      return 'app_asset';
    }
  } catch {
    // Fall through to 'other_script'.
  }
  return 'other_script';
}

/**
 * Diagnostics captured when the conversion worker itself fails to load or crashes.
 * Sent as extra `conversion_failed` properties to help investigate hypotheses such as
 * stale-tab chunk 404s, client-side blocks, or network errors. Uses fixed allowlisted
 * identifiers and enums only — never raw filenames, full URLs, or paths.
 */
export interface WorkerErrorDiagnostics {
  worker_crash_reason: WorkerCrashReason;
  worker_event_kind?: 'error_event' | 'plain_event';
  worker_file: string;
  worker_error_file?: WorkerErrorFileCategory;
  worker_phase: 'startup' | 'converting';
  worker_attempt: WorkerAttempt;
}

export type WorkerConversionError = Error & {
  workerDiagnostics?: WorkerErrorDiagnostics;
  workerAttempt?: WorkerAttempt;
  errorSiteForAnalytics?: AnalyticsErrorSite;
};

export interface WorkerRetryStartInfo {
  worker_retry: WorkerRetryStatus;
  worker_file: string;
  worker_attempt: 2;
}

export interface WorkerRecoveryInfo {
  worker_recovery: WorkerRecoveryStatus;
  worker_file: string;
  worker_attempt: 2;
}

export type WorkerResult = {
  blob: Blob;
  report: PackReport;
  workerAttempt: WorkerAttempt;
  workerFile: string;
};

export class WorkerLoadError extends Error {}

const WORKER_RETRY_DELAY_MS = 500;

function attachWorkerDiagnostics(
  err: unknown,
  diagnostics: WorkerErrorDiagnostics
): WorkerConversionError {
  if (err instanceof Error && Object.isExtensible(err)) {
    (err as WorkerConversionError).workerDiagnostics = diagnostics;
    return err as WorkerConversionError;
  }
  const error: WorkerConversionError = new Error(err instanceof Error ? err.message : String(err));
  if (err instanceof Error && err.name) {
    error.name = err.name;
  }
  error.workerDiagnostics = diagnostics;
  return error;
}

function attachWorkerAttempt(
  err: unknown,
  attemptNumber: WorkerAttempt
): WorkerConversionError {
  if (err instanceof Error && Object.isExtensible(err)) {
    (err as WorkerConversionError).workerAttempt = attemptNumber;
    return err as WorkerConversionError;
  }
  const error: WorkerConversionError = new Error(err instanceof Error ? err.message : String(err));
  if (err instanceof Error && err.name) {
    error.name = err.name;
  }
  error.workerAttempt = attemptNumber;
  return error;
}

/**
 * Executes pack conversion inside a Web Worker.
 */
export async function convertPackWithWorker(
  file: File,
  options: ConversionOptions,
  onProgress?: (processed: number, total: number) => void,
  preloadedBuffer?: ArrayBuffer | null,
  onWorkerRecovered?: (recovery: WorkerRecoveryInfo) => void,
  onWorkerRetryStarted?: (retry: WorkerRetryStartInfo) => void
): Promise<WorkerResult> {
  // Share the read across attempts, even if the first worker fails while it's pending.
  let input: Promise<ArrayBuffer> | undefined;
  const attempt = (attemptNumber: WorkerAttempt) => new Promise<WorkerResult>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(converterWorkerUrl, { type: 'module' });
    } catch (err) {
      const startupError = attachWorkerDiagnostics(err, {
        worker_crash_reason: 'WORKER_STARTUP_FAILED',
        worker_file: WORKER_FILE,
        worker_phase: 'startup',
        worker_attempt: attemptNumber,
      });
      startupError.errorSiteForAnalytics = 'worker_startup';
      reject(attachWorkerAttempt(startupError, attemptNumber));
      return;
    }

    let settled = false;
    let ready = false;
    let fileBuffer: ArrayBuffer | undefined;
    let messagePosted = false;
    let recoveryNotified = false;
    const currentPhase = (): 'startup' | 'converting' => (ready ? 'converting' : 'startup');
    const finishResolve = (value: WorkerResult) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve(value);
    };
    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(attachWorkerAttempt(err, attemptNumber));
    };

    const postIfReady = () => {
      // Transferring detaches the buffer. A failed fetch must leave it intact for the retry.
      if (settled || messagePosted || !ready || !fileBuffer) return;
      try {
        messagePosted = true;
        worker.postMessage({ fileBuffer, fileName: file.name, options }, [fileBuffer]);
      } catch (err) {
        const postError = attachWorkerDiagnostics(err, {
          worker_crash_reason: 'WORKER_MESSAGE_ERROR',
          worker_file: WORKER_FILE,
          worker_phase: 'converting',
          worker_attempt: attemptNumber,
        });
        postError.errorSiteForAnalytics = 'worker_post_message';
        finishReject(postError);
      }
    };

    worker.onmessage = (e) => {
      if (settled) return;
      const data = e.data;
      if (data.type === 'ready') {
        ready = true;
        if (attemptNumber === 2 && !recoveryNotified) {
          recoveryNotified = true;
          try {
            onWorkerRecovered?.({
              worker_recovery: 'WORKER_RETRY_RECOVERED',
              worker_file: WORKER_FILE,
              worker_attempt: 2,
            });
          } catch { /* ignore telemetry errors */ }
        }
        postIfReady();
      } else if (data.type === 'progress') {
        if (onProgress) onProgress(data.processedCount, data.totalFiles);
      } else if (data.type === 'complete') {
        const blob = new Blob([data.buffer], { type: 'application/zip' });
        finishResolve({ blob, report: data.report, workerAttempt: attemptNumber, workerFile: WORKER_FILE });
      } else if (data.type === 'error') {
        const workerError: WorkerConversionError = isReadFailure(data.readFailure)
          ? new PackReadError(data.error, data.readFailure)
          : new Error(data.error);
        if (isAnalyticsErrorName(data.errorName)) workerError.name = data.errorName;
        workerError.errorSiteForAnalytics = 'worker_catch';
        finishReject(workerError);
      }
    };

    worker.onerror = (err) => {
      err.preventDefault?.();
      // A failed script fetch fires a plain Event. An uncaught exception fires an ErrorEvent.
      const isErrorEvent = typeof ErrorEvent !== 'undefined' && err instanceof ErrorEvent;
      const isStartup = !ready;
      const message = err.message || (isStartup ? 'Worker failed to load' : 'Worker runtime error');
      const error: WorkerConversionError = isStartup && !isErrorEvent
        ? new WorkerLoadError(message)
        : new Error(message);
      error.workerDiagnostics = {
        worker_crash_reason: isStartup ? 'WORKER_STARTUP_FAILED' : 'WORKER_RUNTIME_ERROR',
        worker_event_kind: isErrorEvent ? 'error_event' : 'plain_event',
        worker_file: WORKER_FILE,
        worker_error_file: classifyWorkerErrorFile(err.filename, WORKER_FILE),
        worker_phase: currentPhase(),
        worker_attempt: attemptNumber,
      };
      error.errorSiteForAnalytics = 'worker_onerror';
      finishReject(error);
    };

    worker.onmessageerror = () => {
      const error: WorkerConversionError = new Error('Worker message deserialization failed');
      error.workerDiagnostics = {
        worker_crash_reason: 'WORKER_MESSAGE_ERROR',
        worker_file: WORKER_FILE,
        worker_phase: currentPhase(),
        worker_attempt: attemptNumber,
      };
      error.errorSiteForAnalytics = 'worker_onmessageerror';
      finishReject(error);
    };

    input ??= preloadedBuffer && preloadedBuffer.byteLength > 0 ? Promise.resolve(preloadedBuffer) : file.arrayBuffer();
    input.then(buffer => {
      fileBuffer = buffer;
      postIfReady();
    }, finishReject);
  });

  try {
    return await attempt(1);
  } catch (err) {
    if (!(err instanceof WorkerLoadError)) throw err;
    await new Promise(resolve => setTimeout(resolve, WORKER_RETRY_DELAY_MS));
    try {
      onWorkerRetryStarted?.({
        worker_retry: 'WORKER_RETRY_STARTED',
        worker_file: WORKER_FILE,
        worker_attempt: 2,
      });
    } catch { /* ignore telemetry errors */ }
    return await attempt(2);
  }
}
