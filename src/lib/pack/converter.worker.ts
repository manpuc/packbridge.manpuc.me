import { getErrorNameForAnalytics } from '../analytics';
import { PackReadError } from './read-failure';
import type { ConversionOptions } from './types';
import { convertBuffer } from './convert-core';

self.onmessage = async (e: MessageEvent<{ fileBuffer: ArrayBuffer; fileName: string; options: ConversionOptions }>) => {
  const { fileName, options } = e.data;
  const fileBuffer = e.data.fileBuffer;
  (e.data as { fileBuffer: ArrayBuffer | null }).fileBuffer = null;

  try {
    const { buffer: outputBuffer, report } = await convertBuffer(
      fileBuffer,
      fileName,
      options,
      (processedCount, totalFiles) => {
        postMessage({ type: 'progress', processedCount, totalFiles });
      }
    );

    const bufferToTransfer = (outputBuffer.byteOffset === 0 && outputBuffer.byteLength === outputBuffer.buffer.byteLength)
      ? outputBuffer.buffer
      : outputBuffer.buffer.slice(outputBuffer.byteOffset, outputBuffer.byteOffset + outputBuffer.byteLength);

    postMessage(
      { type: 'complete', buffer: bufferToTransfer, report },
      { transfer: [bufferToTransfer] }
    );
  } catch (err) {
    postMessage({
      type: 'error',
      ...(err instanceof PackReadError && err.readFailure && { readFailure: err.readFailure }),
      // Allowlisted class name only; the original name used to be dropped here,
      // which is why runtime_error reports arrived as error_message: unknown.
      errorName: getErrorNameForAnalytics(err),
      error: err instanceof Error ? err.message : 'Unknown worker error'
    });
  }
};

// The client keeps ownership of the input until the worker script has loaded.
postMessage({ type: 'ready' });
