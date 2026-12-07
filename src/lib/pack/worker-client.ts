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
): Promise<{ blob: Blob; report: PackReport }> {
  return new Promise((resolve, reject) => {
    const workerFile = baseName(converterWorkerUrl) ?? 'unknown';
    let worker: Worker;
    try {
      worker = new Worker(converterWorkerUrl, { type: 'module' });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    let settled = false;
    let messagePosted = false;
    const finishResolve = (value: { blob: Blob; report: PackReport }) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve(value);
    };
    const finishReject = (err: Error) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(err);
    };

    worker.onmessage = (e) => {
      const data = e.data;
      if (data.type === 'progress') {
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
      const error: WorkerConversionError = new Error(err.message || 'Worker failed to load');
      error.workerDiagnostics = {
        // A failed worker-script fetch (404 / network / block) fires a plain Event;
        // an uncaught error inside the worker fires an ErrorEvent.
        worker_event_kind: typeof ErrorEvent !== 'undefined' && err instanceof ErrorEvent ? 'error_event' : 'plain_event',
        worker_file: workerFile,
        worker_error_file: err.filename ? baseName(err.filename) : undefined,
        worker_phase: messagePosted ? 'converting' : 'startup',
      };
      finishReject(error);
    };

    worker.onmessageerror = () => {
      finishReject(new Error('Worker message deserialization failed'));
    };

    const bufferPromise = preloadedBuffer && preloadedBuffer.byteLength > 0 ? Promise.resolve(preloadedBuffer) : file.arrayBuffer();
    bufferPromise.then(fileBuffer => {
      if (settled) return;
      messagePosted = true;
      worker.postMessage({ fileBuffer, fileName: file.name, options }, [fileBuffer]);
    }).catch(err => {
      finishReject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}
