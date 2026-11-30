import type { PackReport, ConversionOptions } from './types';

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
    let worker: Worker;
    try {
      worker = new Worker(new URL('./converter.worker.ts', import.meta.url), { type: 'module' });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }

    let settled = false;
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
      finishReject(new Error(err.message || 'Worker failed to load'));
    };

    worker.onmessageerror = () => {
      finishReject(new Error('Worker message deserialization failed'));
    };

    const bufferPromise = preloadedBuffer && preloadedBuffer.byteLength > 0 ? Promise.resolve(preloadedBuffer) : file.arrayBuffer();
    bufferPromise.then(fileBuffer => {
      if (settled) return;
      worker.postMessage({ fileBuffer, fileName: file.name, options }, [fileBuffer]);
    }).catch(err => {
      finishReject(err instanceof Error ? err : new Error(String(err)));
    });
  });
}
