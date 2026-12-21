import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { convertPackWithWorker, WorkerLoadError, type WorkerConversionError } from './worker-client';
import type { ConversionOptions } from './types';

const options: ConversionOptions = {
  direction: 'java-to-bedrock',
  enableGuiConversion: false,
  enableAudioReencode: false,
};
const file = new File(['pack'], 'pack.zip');
const workers: FakeWorker[] = [];

class FakeWorker {
  onmessage?: (event: MessageEvent) => void;
  onerror?: (event: Event) => void;
  onmessageerror?: () => void;
  terminate = vi.fn();
  // Simulate the browser detaching the sender's buffer on transfer.
  postMessage = vi.fn((data, transfer: ArrayBuffer[]) => structuredClone(data, { transfer }));

  constructor() {
    workers.push(this);
  }

  send(type: string, fields = {}) {
    this.onmessage?.(new MessageEvent('message', { data: { type, ...fields } }));
  }
}

class FakeErrorEvent extends Event {
  message = 'Worker script exception';
  filename = 'https://example.com/assets/worker.js?private';
}

describe('conversion worker startup', () => {
  beforeEach(() => {
    workers.length = 0;
    vi.useFakeTimers();
    vi.stubGlobal('Worker', FakeWorker);
    vi.stubGlobal('ErrorEvent', FakeErrorEvent);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('omits worker recovery fields on a normal first-attempt success', async () => {
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8));
    workers[0].send('ready');
    await Promise.resolve();
    workers[0].send('complete', { buffer: new ArrayBuffer(4), report: { convertedCount: 1 } });
    const resolved = await result;
    expect(resolved.workerRecovery).toBeUndefined();
    expect(resolved.workerFile).toBeUndefined();
    expect(workers).toHaveLength(1);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('retries a failed fetch once after 500 ms without losing the preloaded input', async () => {
    const input = new Uint8Array([1, 2, 3]).buffer;
    const read = vi.spyOn(file, 'arrayBuffer');
    const progress = vi.fn();
    const result = convertPackWithWorker(file, options, progress, input);
    await Promise.resolve();
    const first = workers[0];
    expect(first.postMessage).not.toHaveBeenCalled();
    first.onerror?.(new Event('error'));
    expect(first.terminate).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(499);
    expect(workers).toHaveLength(1);
    expect(input.byteLength).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(workers).toHaveLength(2);

    first.send('ready');
    first.send('progress', { processedCount: 0, totalFiles: 1 });
    expect(first.postMessage).not.toHaveBeenCalled();
    const retry = workers[1];
    retry.send('ready');
    expect(retry.postMessage).toHaveBeenCalledOnce();
    expect(retry.postMessage).toHaveReturnedWith({
      fileBuffer: new Uint8Array([1, 2, 3]).buffer, fileName: file.name, options,
    });
    expect(input.byteLength).toBe(0);
    expect(read).not.toHaveBeenCalled();
    retry.send('progress', { processedCount: 1, totalFiles: 1 });
    retry.send('complete', { buffer: new ArrayBuffer(4), report: { convertedCount: 1 } });
    await expect(result).resolves.toMatchObject({
      blob: { size: 4 },
      report: { convertedCount: 1 },
      workerRecovery: 'WORKER_RETRY_RECOVERED',
      workerFile: expect.stringMatching(/^[^/?#\\]+$/),
    });
    expect(progress).toHaveBeenCalledExactlyOnceWith(1, 1);
    expect(retry.terminate).toHaveBeenCalledOnce();
  });

  it('shares a pending file read with the replacement worker', async () => {
    let finishRead!: (buffer: ArrayBuffer) => void;
    const read = vi.spyOn(file, 'arrayBuffer').mockReturnValue(new Promise(resolve => { finishRead = resolve; }));
    const result = convertPackWithWorker(file, options);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    workers[1].send('ready');
    expect(workers[1].postMessage).not.toHaveBeenCalled();
    finishRead(new ArrayBuffer(8));
    await Promise.resolve();
    expect(read).toHaveBeenCalledOnce();
    expect(workers[0].postMessage).not.toHaveBeenCalled();
    expect(workers[1].postMessage).toHaveBeenCalledOnce();
    workers[1].send('complete', { buffer: new ArrayBuffer(4), report: { convertedCount: 0 } });
    await expect(result).resolves.toMatchObject({
      report: { convertedCount: 0 },
      workerRecovery: 'WORKER_RETRY_RECOVERED',
      workerFile: expect.stringMatching(/^[^/?#\\]+$/),
    });
    expect(workers).toHaveLength(2);
  });

  it('stops after two failed fetches and preserves the worker diagnostics', async () => {
    const result = convertPackWithWorker(file, options);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    workers[1].onerror?.(new Event('error'));
    await expect(result).rejects.toBeInstanceOf(WorkerLoadError);
    await expect(result).rejects.toMatchObject({
      message: 'Worker failed to load',
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_STARTUP_FAILED',
        worker_event_kind: 'plain_event',
        worker_phase: 'startup',
        worker_file: expect.stringMatching(/^[^/?#\\]+$/),
      },
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(workers).toHaveLength(2);
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('does not retry a synchronous constructor failure and tags it as WORKER_STARTUP_FAILED', async () => {
    const error = new DOMException('Worker blocked', 'SecurityError');
    const blocked = vi.fn(function () { throw error; });
    vi.stubGlobal('Worker', blocked);
    await expect(convertPackWithWorker(file, options)).rejects.toBe(error);
    expect((error as WorkerConversionError).workerDiagnostics).toMatchObject({
      worker_crash_reason: 'WORKER_STARTUP_FAILED',
      worker_phase: 'startup',
      worker_file: expect.stringMatching(/^[^/?#\\]+$/),
    });
    expect((error as WorkerConversionError).workerDiagnostics?.worker_event_kind).toBeUndefined();
    expect(blocked).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([1, 2])('propagates a startup ErrorEvent on attempt %i without retrying it', async (attempt) => {
    const result = convertPackWithWorker(file, options);
    if (attempt === 2) {
      workers[0].onerror?.(new Event('error'));
      await vi.advanceTimersByTimeAsync(500);
    }
    workers[attempt - 1].onerror?.(new FakeErrorEvent('error'));
    await expect(result).rejects.toMatchObject({
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_STARTUP_FAILED',
        worker_event_kind: 'error_event',
        worker_error_file: 'worker.js',
        worker_phase: 'startup',
      },
    });
    expect(vi.getTimerCount()).toBe(0);
    expect(workers).toHaveLength(attempt);
  });

  it.each([
    [
      'plain event after ready',
      (worker: FakeWorker) => worker.onerror?.(new Event('error')),
      {
        worker_crash_reason: 'WORKER_RUNTIME_ERROR',
        worker_event_kind: 'plain_event',
        worker_phase: 'converting',
        worker_file: expect.stringMatching(/^[^/?#\\]+$/),
      },
    ],
    [
      'ErrorEvent after ready',
      (worker: FakeWorker) => worker.onerror?.(new FakeErrorEvent('error')),
      {
        worker_crash_reason: 'WORKER_RUNTIME_ERROR',
        worker_event_kind: 'error_event',
        worker_error_file: 'worker.js',
        worker_phase: 'converting',
        worker_file: expect.stringMatching(/^[^/?#\\]+$/),
      },
    ],
    [
      'conversion error',
      (worker: FakeWorker) => worker.send('error', { error: 'Worker failed to load' }),
      undefined,
    ],
    [
      'message error',
      (worker: FakeWorker) => worker.onmessageerror?.(),
      {
        worker_crash_reason: 'WORKER_MESSAGE_ERROR',
        worker_phase: 'converting',
        worker_file: expect.stringMatching(/^[^/?#\\]+$/),
      },
    ],
  ] as const)('does not retry a %s', async (_, fail, expectedDiagnostics) => {
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8));
    workers[0].send('ready');
    await Promise.resolve();
    expect(workers[0].postMessage).toHaveBeenCalledOnce();
    fail(workers[0]);
    const rejected = await result.then(
      () => { throw new Error('Expected promise to reject'); },
      (err: WorkerConversionError) => err
    );
    expect(rejected).toBeInstanceOf(Error);
    if (expectedDiagnostics) {
      expect(rejected.workerDiagnostics).toMatchObject(expectedDiagnostics);
      if (!('worker_event_kind' in expectedDiagnostics)) {
        expect(rejected.workerDiagnostics?.worker_event_kind).toBeUndefined();
      }
    } else {
      expect(rejected.workerDiagnostics).toBeUndefined();
    }
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not retry a postMessage failure and tags it as WORKER_MESSAGE_ERROR', async () => {
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8));
    const cloneError = new DOMException('Data cannot be cloned', 'DataCloneError');
    workers[0].postMessage.mockImplementationOnce(() => { throw cloneError; });
    workers[0].send('ready');
    await expect(result).rejects.toBe(cloneError);
    expect((cloneError as WorkerConversionError).workerDiagnostics).toMatchObject({
      worker_crash_reason: 'WORKER_MESSAGE_ERROR',
      worker_phase: 'converting',
      worker_file: expect.stringMatching(/^[^/?#\\]+$/),
    });
    expect((cloneError as WorkerConversionError).workerDiagnostics?.worker_event_kind).toBeUndefined();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
