import type { PackReport, ConversionOptions, WorkerCrashReason, WorkerRecoveryStatus } from './types';
// Bundled worker entry URL (Vite emits the hashed converter.worker chunk for this import).
import converterWorkerUrl from './converter.worker.ts?worker&url';

export type { WorkerCrashReason, WorkerRecoveryStatus };

/**
 * Diagnostics captured when the conversion worker itself fails to load or crashes.
 * Sent as extra `conversion_failed` properties so a stale-tab chunk 404 (old deploy)
 * can be told apart from a client-side block. Basenames only — never full URLs or paths.
 */
export interface WorkerErrorDiagnostics {
  worker_crash_reason: WorkerCrashReason;
  worker_event_kind?: 'error_event' | 'plain_event';
  worker_file: string;
  worker_error_file?: string;
  worker_phase: 'startup' | 'converting';
}

export type WorkerConversionError = Error & { workerDiagnostics?: WorkerErrorDiagnostics };

export type WorkerResult = {
  blob: Blob;
  report: PackReport;
  workerRecovery?: WorkerRecoveryStatus;
  workerFile?: string;
};

export class WorkerLoadError extends Error {}

const WORKER_RETRY_DELAY_MS = 500;

function baseName(urlOrPath: string): string | undefined {
  const name = urlOrPath.split(/[?#]/)[0].split(/[/\\]/).pop();
  return name || undefined;
}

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

/**
 * Executes pack conversion inside a Web Worker.
 */
export async function convertPackWithWorker(
  file: File,
  options: ConversionOptions,
  onProgress?: (processed: number, total: number) => void,
  preloadedBuffer?: ArrayBuffer | null
): Promise<WorkerResult> {
  const workerFile = baseName(converterWorkerUrl) ?? 'unknown';
  // Share the read across attempts, even if the first worker fails while it's pending.
  let input: Promise<ArrayBuffer> | undefined;
  const attempt = () => new Promise<WorkerResult>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(converterWorkerUrl, { type: 'module' });
    } catch (err) {
      reject(attachWorkerDiagnostics(err, {
        worker_crash_reason: 'WORKER_STARTUP_FAILED',
        worker_file: workerFile,
        worker_phase: 'startup',
      }));
      return;
    }

    let settled = false;
    let ready = false;
    let fileBuffer: ArrayBuffer | undefined;
    let messagePosted = false;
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
      reject(err instanceof Error ? err : new Error(String(err)));
    };

    const postIfReady = () => {
      // Transferring detaches the buffer. A failed fetch must leave it intact for the retry.
      if (settled || messagePosted || !ready || !fileBuffer) return;
      try {
        messagePosted = true;
        worker.postMessage({ fileBuffer, fileName: file.name, options }, [fileBuffer]);
      } catch (err) {
        finishReject(attachWorkerDiagnostics(err, {
          worker_crash_reason: 'WORKER_MESSAGE_ERROR',
          worker_file: workerFile,
          worker_phase: 'converting',
        }));
      }
    };

    worker.onmessage = (e) => {
      if (settled) return;
      const data = e.data;
      if (data.type === 'ready') {
        ready = true;
        postIfReady();
      } else if (data.type === 'progress') {
        if (onProgress) onProgress(data.processedCount, data.totalFiles);
      } else if (data.type === 'complete') {
        const blob = new Blob([data.buffer], { type: 'application/zip' });
        finishResolve({ blob, report: data.report });
      } else if (data.type === 'error') {
        finishReject(new Error(data.error));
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
        worker_file: workerFile,
        worker_error_file: err.filename ? baseName(err.filename) : undefined,
        worker_phase: messagePosted ? 'converting' : 'startup',
      };
      finishReject(error);
    };

    worker.onmessageerror = () => {
      const error: WorkerConversionError = new Error('Worker message deserialization failed');
      error.workerDiagnostics = {
        worker_crash_reason: 'WORKER_MESSAGE_ERROR',
        worker_file: workerFile,
        worker_phase: messagePosted ? 'converting' : 'startup',
      };
      finishReject(error);
    };

    input ??= preloadedBuffer && preloadedBuffer.byteLength > 0 ? Promise.resolve(preloadedBuffer) : file.arrayBuffer();
    input.then(buffer => {
      fileBuffer = buffer;
      postIfReady();
    }, finishReject);
  });

  try {
    return await attempt();
  } catch (err) {
    if (!(err instanceof WorkerLoadError)) throw err;
    await new Promise(resolve => setTimeout(resolve, WORKER_RETRY_DELAY_MS));
    const result = await attempt();
    return {
      ...result,
      workerRecovery: 'WORKER_RETRY_RECOVERED',
      workerFile,
    };
  }
}
