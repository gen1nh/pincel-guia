import { MESH_LIMITS } from '../domain/site-config';
import type { MeshWorkerRequest, MeshWorkerResponse } from './mesh-worker';

export type MeshWorkerPayload = MeshWorkerRequest extends infer R
  ? R extends MeshWorkerRequest
    ? Omit<R, 'id'>
    : never
  : never;

export type MeshWorkerSuccess = Extract<MeshWorkerResponse, { ok: true }>;

export type MeshWorkerJob = {
  promise: Promise<MeshWorkerSuccess>;
  /** Terminates the worker immediately; the promise rejects 'cancelled'. */
  cancel: () => void;
};

let nextJobId = 0;

/**
 * Runs one mesh job in a fresh dedicated worker. Timeout and cancel are
 * real: both terminate the worker, so a synchronous parse inside it
 * cannot keep running (or freeze the tab) after the user gives up.
 * Rejects with Error messages 'timeout', 'cancelled',
 * 'worker-unavailable' (no Worker support / worker script failed to
 * load — callers may fall back), or the worker's own error code.
 */
export function runMeshWorker(
  request: MeshWorkerPayload,
  timeoutMs: number = MESH_LIMITS.parseTimeoutMs,
): MeshWorkerJob {
  let cancel = () => {};
  const promise = new Promise<MeshWorkerSuccess>((resolve, reject) => {
    if (typeof Worker === 'undefined') {
      reject(new Error('worker-unavailable'));
      return;
    }
    let worker: Worker;
    try {
      worker = new Worker(new URL('./mesh-worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      reject(new Error('worker-unavailable'));
      return;
    }
    const id = ++nextJobId;
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      worker.terminate();
      finish();
    };
    const timer = window.setTimeout(() => {
      settle(() => reject(new Error('timeout')));
    }, timeoutMs);
    cancel = () => settle(() => reject(new Error('cancelled')));
    worker.addEventListener(
      'message',
      (event: MessageEvent<MeshWorkerResponse>) => {
        if (event.data.id !== id) return;
        if (event.data.ok) {
          const data = event.data;
          settle(() => resolve(data));
        } else {
          const error = event.data.error || 'parse-error';
          settle(() => reject(new Error(error)));
        }
      },
    );
    worker.addEventListener('error', () => {
      settle(() => reject(new Error('worker-unavailable')));
    });
    const copy = request.buffer.slice(0);
    worker.postMessage({ ...request, id, buffer: copy }, [copy]);
  });
  return { promise, cancel: () => cancel() };
}
