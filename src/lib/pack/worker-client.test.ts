import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  convertPackWithWorker,
  WORKER_FILE,
  WorkerLoadError,
  type WorkerConversionError,
} from './worker-client';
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
  filename: string;

  constructor(type: string, filename = 'https://example.com/assets/worker.js?private') {
    super(type);
    this.filename = filename;
  }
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

  it.each(['zip_method', 'java_metadata', '__proto__', 'private/path', null])(
    'retains only a recognized error subtype from the worker (%s)', async readFailure => {
      const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8));
      workers[0].send('ready');
      await Promise.resolve();
      const message = readFailure === 'java_metadata' ? 'INVALID_PACK' : 'Invalid or corrupted ZIP archive';
      workers[0].send('error', { error: message, readFailure });
      const failure = await result.catch(e => e);
      expect(failure.message).toBe(message);
      expect(failure.readFailure).toBe(readFailure === 'zip_method' || readFailure === 'java_metadata' ? readFailure : undefined);
      expect(workers).toHaveLength(1);
    },
  );

  it('reports workerAttempt 1 and WORKER_FILE without retry or recovery callbacks on first-attempt success', async () => {
    const onRecovered = vi.fn();
    const onRetryStarted = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), onRecovered, onRetryStarted);
    workers[0].send('ready');
    await Promise.resolve();
    workers[0].send('complete', { buffer: new ArrayBuffer(4), report: { convertedCount: 1 } });
    const resolved = await result;
    expect(resolved.workerAttempt).toBe(1);
    expect(resolved.workerFile).toBe(WORKER_FILE);
    expect(WORKER_FILE).toMatch(/^converter\.worker/);
    expect(onRetryStarted).not.toHaveBeenCalled();
    expect(onRecovered).not.toHaveBeenCalled();
    expect(workers).toHaveLength(1);
    expect(workers[0].terminate).toHaveBeenCalledOnce();
  });

  it('retries a failed fetch once after 500 ms and fires onWorkerRetryStarted before onWorkerRecovered', async () => {
    const input = new Uint8Array([1, 2, 3]).buffer;
    const read = vi.spyOn(file, 'arrayBuffer');
    const progress = vi.fn();
    const calls: string[] = [];
    const onRecovered = vi.fn(() => calls.push('recovered'));
    const onRetryStarted = vi.fn(() => calls.push('retry_started'));
    const result = convertPackWithWorker(file, options, progress, input, onRecovered, onRetryStarted);
    await Promise.resolve();
    const first = workers[0];
    expect(first.postMessage).not.toHaveBeenCalled();
    first.onerror?.(new Event('error'));
    expect(first.terminate).toHaveBeenCalledOnce();
    expect(onRetryStarted).not.toHaveBeenCalled();
    expect(onRecovered).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(499);
    expect(workers).toHaveLength(1);
    expect(onRetryStarted).not.toHaveBeenCalled();
    expect(input.byteLength).toBe(3);
    await vi.advanceTimersByTimeAsync(1);
    expect(onRetryStarted).toHaveBeenCalledExactlyOnceWith({
      worker_retry: 'WORKER_RETRY_STARTED',
      worker_file: WORKER_FILE,
      worker_attempt: 2,
    });
    expect(onRecovered).not.toHaveBeenCalled();
    expect(workers).toHaveLength(2);

    first.send('ready');
    first.send('progress', { processedCount: 0, totalFiles: 1 });
    expect(first.postMessage).not.toHaveBeenCalled();
    expect(onRecovered).not.toHaveBeenCalled();

    const retry = workers[1];
    retry.send('ready');
    expect(onRecovered).toHaveBeenCalledExactlyOnceWith({
      worker_recovery: 'WORKER_RETRY_RECOVERED',
      worker_file: WORKER_FILE,
      worker_attempt: 2,
    });
    expect(calls).toEqual(['retry_started', 'recovered']);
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
      workerAttempt: 2,
      workerFile: WORKER_FILE,
    });
    expect(progress).toHaveBeenCalledExactlyOnceWith(1, 1);
    expect(retry.terminate).toHaveBeenCalledOnce();
  });

  it('tracks worker recovery separately even when attempt 2 fails with a caught conversion error', async () => {
    const onRecovered = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), onRecovered);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    workers[1].send('ready');
    expect(onRecovered).toHaveBeenCalledExactlyOnceWith({
      worker_recovery: 'WORKER_RETRY_RECOVERED',
      worker_file: WORKER_FILE,
      worker_attempt: 2,
    });
    workers[1].send('error', { error: 'Archive parse failed' });
    const rejected = await result.then(
      () => { throw new Error('Expected promise to reject'); },
      (err: WorkerConversionError) => err
    );
    expect(rejected.workerAttempt).toBe(2);
    expect(rejected.workerDiagnostics).toBeUndefined();
    expect(workers[1].terminate).toHaveBeenCalledOnce();
  });

  it('tracks worker recovery separately even when attempt 2 fails with worker.onerror', async () => {
    const onRecovered = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), onRecovered);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    workers[1].send('ready');
    expect(onRecovered).toHaveBeenCalledOnce();
    workers[1].onerror?.(new FakeErrorEvent('error'));
    const rejected = await result.then(
      () => { throw new Error('Expected promise to reject'); },
      (err: WorkerConversionError) => err
    );
    expect(rejected.workerAttempt).toBe(2);
    expect(rejected.workerDiagnostics).toMatchObject({
      worker_crash_reason: 'WORKER_RUNTIME_ERROR',
      worker_phase: 'converting',
      worker_attempt: 2,
      worker_file: WORKER_FILE,
      worker_error_file: 'other_script',
    });
  });

  it('shares a pending file read with the replacement worker', async () => {
    let finishRead!: (buffer: ArrayBuffer) => void;
    const read = vi.spyOn(file, 'arrayBuffer').mockReturnValue(new Promise(resolve => { finishRead = resolve; }));
    const onRecovered = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, undefined, onRecovered);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    workers[1].send('ready');
    expect(onRecovered).toHaveBeenCalledOnce();
    expect(workers[1].postMessage).not.toHaveBeenCalled();
    finishRead(new ArrayBuffer(8));
    await Promise.resolve();
    expect(read).toHaveBeenCalledOnce();
    expect(workers[0].postMessage).not.toHaveBeenCalled();
    expect(workers[1].postMessage).toHaveBeenCalledOnce();
    workers[1].send('complete', { buffer: new ArrayBuffer(4), report: { convertedCount: 0 } });
    await expect(result).resolves.toMatchObject({
      report: { convertedCount: 0 },
      workerAttempt: 2,
      workerFile: WORKER_FILE,
    });
    expect(workers).toHaveLength(2);
  });

  it('stops after two failed fetches and tags attempt 2 after firing onWorkerRetryStarted without firing onWorkerRecovered', async () => {
    const onRecovered = vi.fn();
    const onRetryStarted = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, undefined, onRecovered, onRetryStarted);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    expect(onRetryStarted).toHaveBeenCalledExactlyOnceWith({
      worker_retry: 'WORKER_RETRY_STARTED',
      worker_file: WORKER_FILE,
      worker_attempt: 2,
    });
    workers[1].onerror?.(new Event('error'));
    await expect(result).rejects.toBeInstanceOf(WorkerLoadError);
    await expect(result).rejects.toMatchObject({
      message: 'Worker failed to load',
      workerAttempt: 2,
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_STARTUP_FAILED',
        worker_event_kind: 'plain_event',
        worker_phase: 'startup',
        worker_file: WORKER_FILE,
        worker_attempt: 2,
      },
    });
    expect(onRecovered).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(workers).toHaveLength(2);
    for (const worker of workers) expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('does not retry a synchronous constructor failure and tags it as WORKER_STARTUP_FAILED attempt 1', async () => {
    const error = new DOMException('Worker blocked', 'SecurityError');
    const blocked = vi.fn(function () { throw error; });
    const onRetryStarted = vi.fn();
    vi.stubGlobal('Worker', blocked);
    await expect(convertPackWithWorker(file, options, undefined, undefined, undefined, onRetryStarted)).rejects.toBe(error);
    expect((error as WorkerConversionError).workerAttempt).toBe(1);
    expect((error as WorkerConversionError).workerDiagnostics).toMatchObject({
      worker_crash_reason: 'WORKER_STARTUP_FAILED',
      worker_phase: 'startup',
      worker_file: WORKER_FILE,
      worker_attempt: 1,
    });
    expect((error as WorkerConversionError).workerDiagnostics?.worker_event_kind).toBeUndefined();
    expect(onRetryStarted).not.toHaveBeenCalled();
    expect(blocked).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('fires onWorkerRetryStarted even if attempt 2 constructor throws synchronously', async () => {
    const onRetryStarted = vi.fn();
    const onRecovered = vi.fn();
    const ctorError = new DOMException('Worker blocked', 'SecurityError');
    let calls = 0;
    vi.stubGlobal('Worker', class extends FakeWorker {
      constructor() {
        calls += 1;
        if (calls === 2) throw ctorError;
        super();
      }
    });
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), onRecovered, onRetryStarted);
    const rejected = result.then(
      () => { throw new Error('Expected promise to reject'); },
      (err: WorkerConversionError) => err
    );
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    expect(await rejected).toBe(ctorError);
    expect(onRetryStarted).toHaveBeenCalledExactlyOnceWith({
      worker_retry: 'WORKER_RETRY_STARTED',
      worker_file: WORKER_FILE,
      worker_attempt: 2,
    });
    expect(onRecovered).not.toHaveBeenCalled();
    expect((ctorError as WorkerConversionError).workerAttempt).toBe(2);
    expect((ctorError as WorkerConversionError).workerDiagnostics).toMatchObject({
      worker_crash_reason: 'WORKER_STARTUP_FAILED',
      worker_phase: 'startup',
      worker_file: WORKER_FILE,
      worker_attempt: 2,
    });
  });

  it('continues retrying if onWorkerRetryStarted throws', async () => {
    const onRetryStarted = vi.fn(() => { throw new Error('telemetry failure'); });
    const onRecovered = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), onRecovered, onRetryStarted);
    workers[0].onerror?.(new Event('error'));
    await vi.advanceTimersByTimeAsync(500);
    expect(onRetryStarted).toHaveBeenCalledOnce();
    workers[1].send('ready');
    expect(onRecovered).toHaveBeenCalledOnce();
    await Promise.resolve();
    workers[1].send('complete', { buffer: new ArrayBuffer(4), report: { convertedCount: 1 } });
    await expect(result).resolves.toMatchObject({
      workerAttempt: 2,
      workerFile: WORKER_FILE,
    });
  });

  it.each([1, 2] as const)('propagates a startup ErrorEvent on attempt %i without retrying it', async (attempt) => {
    const onRetryStarted = vi.fn();
    const onRecovered = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, undefined, onRecovered, onRetryStarted);
    if (attempt === 2) {
      workers[0].onerror?.(new Event('error'));
      await vi.advanceTimersByTimeAsync(500);
    }
    workers[attempt - 1].onerror?.(new FakeErrorEvent('error'));
    await expect(result).rejects.toMatchObject({
      workerAttempt: attempt,
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_STARTUP_FAILED',
        worker_event_kind: 'error_event',
        worker_error_file: 'other_script',
        worker_phase: 'startup',
        worker_attempt: attempt,
      },
    });
    if (attempt === 1) {
      expect(onRetryStarted).not.toHaveBeenCalled();
    } else {
      expect(onRetryStarted).toHaveBeenCalledOnce();
    }
    expect(onRecovered).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(workers).toHaveLength(attempt);
  });

  it.each([
    ['https://example.com/assets/worker.js?private', 'other_script'],
    ['https://packbridge.manpuc.me/_astro/converter.worker-Rsf6sF7C.js?token=secret', 'worker_script'],
    ['/_astro/chunk-Ab12.js', 'app_asset'],
    ['/ffmpeg/ffmpeg-core.js', 'app_asset'],
    ['file:///Users/alice/alice_secret.js', 'other_script'],
    ['chrome-extension://xyz/private.js', 'other_script'],
  ] as const)('classifies ErrorEvent filename %s into fixed enum %s without leaking raw names', async (filename, expectedCategory) => {
    const result = convertPackWithWorker(file, options);
    workers[0].onerror?.(new FakeErrorEvent('error', filename));
    const rejected = await result.then(
      () => { throw new Error('Expected promise to reject'); },
      (err: WorkerConversionError) => err
    );
    expect(rejected.workerDiagnostics?.worker_error_file).toBe(expectedCategory);
    expect(rejected.workerDiagnostics?.worker_error_file).not.toContain('alice');
    expect(rejected.workerDiagnostics?.worker_error_file).not.toContain('secret');
    expect(rejected.workerDiagnostics?.worker_error_file).not.toContain('private');
  });

  it('aligns worker_phase to converting between ready and postMessage', async () => {
    // Plain event after ready before fileBuffer resolves
    vi.spyOn(file, 'arrayBuffer').mockReturnValue(new Promise(() => {}));
    const plainRes = convertPackWithWorker(file, options);
    workers[0].send('ready');
    expect(workers[0].postMessage).not.toHaveBeenCalled();
    workers[0].onerror?.(new Event('error'));
    await expect(plainRes).rejects.toMatchObject({
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_RUNTIME_ERROR',
        worker_event_kind: 'plain_event',
        worker_phase: 'converting',
        worker_attempt: 1,
      },
    });
    expect(workers).toHaveLength(1);

    // ErrorEvent after ready before fileBuffer resolves
    const errEventRes = convertPackWithWorker(file, options);
    workers[1].send('ready');
    expect(workers[1].postMessage).not.toHaveBeenCalled();
    workers[1].onerror?.(new FakeErrorEvent('error'));
    await expect(errEventRes).rejects.toMatchObject({
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_RUNTIME_ERROR',
        worker_event_kind: 'error_event',
        worker_phase: 'converting',
        worker_attempt: 1,
      },
    });

    // onmessageerror after ready before fileBuffer resolves
    const msgAfterReadyRes = convertPackWithWorker(file, options);
    workers[2].send('ready');
    expect(workers[2].postMessage).not.toHaveBeenCalled();
    workers[2].onmessageerror?.();
    await expect(msgAfterReadyRes).rejects.toMatchObject({
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_MESSAGE_ERROR',
        worker_phase: 'converting',
        worker_attempt: 1,
      },
    });

    // onmessageerror before ready
    const msgBeforeReadyRes = convertPackWithWorker(file, options);
    workers[3].onmessageerror?.();
    await expect(msgBeforeReadyRes).rejects.toMatchObject({
      workerDiagnostics: {
        worker_crash_reason: 'WORKER_MESSAGE_ERROR',
        worker_phase: 'startup',
        worker_attempt: 1,
      },
    });
  });

  it.each([
    [
      'plain event after ready',
      (worker: FakeWorker) => worker.onerror?.(new Event('error')),
      {
        worker_crash_reason: 'WORKER_RUNTIME_ERROR',
        worker_event_kind: 'plain_event',
        worker_phase: 'converting',
        worker_file: WORKER_FILE,
        worker_attempt: 1,
      },
    ],
    [
      'ErrorEvent after ready',
      (worker: FakeWorker) => worker.onerror?.(new FakeErrorEvent('error')),
      {
        worker_crash_reason: 'WORKER_RUNTIME_ERROR',
        worker_event_kind: 'error_event',
        worker_error_file: 'other_script',
        worker_phase: 'converting',
        worker_file: WORKER_FILE,
        worker_attempt: 1,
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
        worker_file: WORKER_FILE,
        worker_attempt: 1,
      },
    ],
  ] as const)('does not retry a %s', async (_, fail, expectedDiagnostics) => {
    const onRetryStarted = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), undefined, onRetryStarted);
    workers[0].send('ready');
    await Promise.resolve();
    expect(workers[0].postMessage).toHaveBeenCalledOnce();
    fail(workers[0]);
    const rejected = await result.then(
      () => { throw new Error('Expected promise to reject'); },
      (err: WorkerConversionError) => err
    );
    expect(rejected).toBeInstanceOf(Error);
    expect(rejected.workerAttempt).toBe(1);
    if (expectedDiagnostics) {
      expect(rejected.workerDiagnostics).toMatchObject(expectedDiagnostics);
      if (!('worker_event_kind' in expectedDiagnostics)) {
        expect(rejected.workerDiagnostics?.worker_event_kind).toBeUndefined();
      }
    } else {
      expect(rejected.workerDiagnostics).toBeUndefined();
    }
    expect(onRetryStarted).not.toHaveBeenCalled();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('does not retry a postMessage failure and tags it as WORKER_MESSAGE_ERROR attempt 1', async () => {
    const onRetryStarted = vi.fn();
    const result = convertPackWithWorker(file, options, undefined, new ArrayBuffer(8), undefined, onRetryStarted);
    const cloneError = new DOMException('Data cannot be cloned', 'DataCloneError');
    workers[0].postMessage.mockImplementationOnce(() => { throw cloneError; });
    workers[0].send('ready');
    await expect(result).rejects.toBe(cloneError);
    expect((cloneError as WorkerConversionError).workerAttempt).toBe(1);
    expect((cloneError as WorkerConversionError).workerDiagnostics).toMatchObject({
      worker_crash_reason: 'WORKER_MESSAGE_ERROR',
      worker_phase: 'converting',
      worker_file: WORKER_FILE,
      worker_attempt: 1,
    });
    expect((cloneError as WorkerConversionError).workerDiagnostics?.worker_event_kind).toBeUndefined();
    expect(onRetryStarted).not.toHaveBeenCalled();
    expect(workers[0].terminate).toHaveBeenCalledOnce();
    expect(workers).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
