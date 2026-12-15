import type { PackReport, ConversionOptions } from './types';
// Bundled worker entry URL (Vite emits the hashed converter.worker chunk for this import).
import converterWorkerUrl from './converter.worker.ts?worker&url';

/**
 * Diagnostics captured when the conversion worker itself fails to load or crashes.
 * Sent as extra `conversion_failed` properties so a stale-tab chunk 404 (old deploy)
 * can be told apart from a client-side block. Basenames only — never full URLs or paths.
 */
export interface WorkerErrorDiagnostics {
  worker_event_kind: 'error_event' | 'plain_event';
  worker_file: string;
  worker_error_file?: string;
  worker_phase: 'startup' | 'converting';
}

export type WorkerConversionError = Error & { workerDiagnostics?: WorkerErrorDiagnostics };

type WorkerResult = { blob: Blob; report: PackReport };

export class WorkerLoadError extends Error {}

const WORKER_RETRY_DELAY_MS = 500;

function baseName(urlOrPath: string): string | undefined {
  const name = urlOrPath.split(/[?#]/)[0].split('/').pop();
  return name || undefined;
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
  // Share the read across attempts, even if the first worker fails while it's pending.
  let input: Promise<ArrayBuffer> | undefined;
  const attempt = () => new Promise<WorkerResult>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(converterWorkerUrl, { type: 'module' });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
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
        finishReject(err);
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
      const message = err.message || 'Worker failed to load';
      const error: WorkerConversionError = !ready && !isErrorEvent
        ? new WorkerLoadError(message)
        : new Error(message);
      error.workerDiagnostics = {
        worker_event_kind: isErrorEvent ? 'error_event' : 'plain_event',
        worker_file: baseName(converterWorkerUrl) ?? 'unknown',
        worker_error_file: err.filename ? baseName(err.filename) : undefined,
        worker_phase: messagePosted ? 'converting' : 'startup',
      };
      finishReject(error);
    };

    worker.onmessageerror = () => {
      finishReject(new Error('Worker message deserialization failed'));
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
    return attempt();
  }
}
