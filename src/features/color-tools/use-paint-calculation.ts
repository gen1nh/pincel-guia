import { useCallback, useEffect, useRef, useState } from 'react';
import type { CatalogPaint } from '../../domain/color/catalog';
import type {
  PaintCalculation,
  PaintCalculationResult,
  PaintWorkerMessage,
  PaintWorkerReply,
  WirePaintCalculation,
} from './paint-calculation';

/**
 * One persistent worker for every paint calculation in the session.
 * Pools are sent once and referenced by id; requests are debounced
 * and tagged, stale replies are ignored (logical cancellation) and a
 * cancel message lets the worker skip queued stale work. A timeout
 * terminates and recreates the worker instead of hanging. Without a
 * worker, small pools fall back to a deferred main-thread calculation;
 * catalog-sized pools report failure with retry instead of freezing.
 */

const DEBOUNCE_MS = 120;
const TIMEOUT_MS = 20_000;
const INLINE_POOL_MAX = 8;
const FALLBACK_POOL_MAX = 80;

type Pending = {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timer: number;
};

let worker: Worker | undefined;
let workerBroken = false;
let nextRequestId = 1;
let nextPoolId = 1;
const pending = new Map<number, Pending>();
const poolIds = new WeakMap<readonly CatalogPaint[], number>();
const sentPools = new Set<number>();

function failAllPending(message: string) {
  for (const [id, entry] of pending) {
    window.clearTimeout(entry.timer);
    entry.reject(new Error(message));
    pending.delete(id);
  }
}

function resetWorker() {
  worker?.terminate();
  worker = undefined;
  sentPools.clear();
}

function ensureWorker(): Worker | undefined {
  if (workerBroken) return undefined;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./mix-search-worker.ts', import.meta.url), {
      type: 'module',
    });
  } catch {
    workerBroken = true;
    return undefined;
  }
  worker.onmessage = ({ data }: MessageEvent<PaintWorkerReply>) => {
    const entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    window.clearTimeout(entry.timer);
    if (data.ok) entry.resolve(data.result);
    else entry.reject(new Error(data.error));
  };
  worker.onerror = () => {
    resetWorker();
    failAllPending('Paint calculation worker failed');
  };
  worker.onmessageerror = () => {
    resetWorker();
    failAllPending('Paint calculation worker message failed');
  };
  return worker;
}

function poolField(
  active: Worker,
  paints: CatalogPaint[] | undefined,
): CatalogPaint[] | { __pool: number } | undefined {
  if (!paints) return undefined;
  if (paints.length <= INLINE_POOL_MAX) return paints;
  let poolId = poolIds.get(paints);
  if (poolId === undefined) {
    poolId = nextPoolId++;
    poolIds.set(paints, poolId);
  }
  if (!sentPools.has(poolId)) {
    sentPools.add(poolId);
    const message: PaintWorkerMessage = { kind: 'pool', poolId, paints };
    active.postMessage(message);
  }
  return { __pool: poolId };
}

function toWire(
  active: Worker,
  request: PaintCalculation,
): WirePaintCalculation {
  const source = request as PaintCalculation & {
    paints?: CatalogPaint[];
    owned?: CatalogPaint[];
    catalog?: CatalogPaint[];
  };
  const { paints, owned, catalog, ...rest } = source;
  return {
    ...rest,
    ...(paints !== undefined ? { paints: poolField(active, paints) } : {}),
    ...(owned !== undefined ? { owned: poolField(active, owned) } : {}),
    ...(catalog !== undefined ? { catalog: poolField(active, catalog) } : {}),
  } as WirePaintCalculation;
}

function poolSize(request: PaintCalculation): number {
  const source = request as PaintCalculation & {
    paints?: CatalogPaint[];
    owned?: CatalogPaint[];
    catalog?: CatalogPaint[];
  };
  return Math.max(
    source.paints?.length ?? 0,
    source.owned?.length ?? 0,
    source.catalog?.length ?? 0,
  );
}

function runCalculation(
  request: PaintCalculation,
  registerCancel: (cancel: () => void) => void,
): Promise<unknown> {
  const active = ensureWorker();
  if (!active) {
    if (poolSize(request) > FALLBACK_POOL_MAX) {
      return Promise.reject(new Error('Paint calculation unavailable'));
    }
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        void import('./paint-calculation')
          .then(({ calculatePaint }) => resolve(calculatePaint(request)))
          .catch(reject);
      }, 0);
      registerCancel(() => window.clearTimeout(timer));
    });
  }
  const id = nextRequestId++;
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      pending.delete(id);
      resetWorker();
      failAllPending('Paint calculation timed out');
      reject(new Error('Paint calculation timed out'));
    }, TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    registerCancel(() => {
      const entry = pending.get(id);
      if (entry) {
        window.clearTimeout(entry.timer);
        pending.delete(id);
      }
      try {
        const message: PaintWorkerMessage = { kind: 'cancel', id };
        active.postMessage(message);
      } catch {
        /* worker already gone; stale replies are ignored by id */
      }
    });
    try {
      const message: PaintWorkerMessage = {
        kind: 'calculate',
        id,
        request: toWire(active, request),
      };
      active.postMessage(message);
    } catch (error) {
      const entry = pending.get(id);
      if (entry) {
        window.clearTimeout(entry.timer);
        pending.delete(id);
      }
      reject(error instanceof Error ? error : new Error('Worker failed'));
    }
  });
}

export function usePaintCalculation<T extends PaintCalculation>(
  request: T | null,
) {
  type Result = PaintCalculationResult<T>;
  const [completed, setCompleted] = useState<{
    request: T;
    ok: boolean;
    result?: Result;
  }>();
  const [retryNonce, setRetryNonce] = useState(0);
  const retry = useCallback(() => setRetryNonce((value) => value + 1), []);
  const lastRequestRef = useRef<T | null>(null);

  useEffect(() => {
    if (!request) return;
    let active = true;
    let cancelInFlight: (() => void) | undefined;
    const isRetry = lastRequestRef.current === request && retryNonce > 0;
    lastRequestRef.current = request;
    const timer = window.setTimeout(
      () => {
        void runCalculation(request, (cancel) => {
          cancelInFlight = cancel;
        }).then(
          (result) => {
            if (active) {
              setCompleted({ request, ok: true, result: result as Result });
            }
          },
          () => {
            if (active) setCompleted({ request, ok: false });
          },
        );
      },
      isRetry ? 0 : DEBOUNCE_MS,
    );
    return () => {
      active = false;
      window.clearTimeout(timer);
      cancelInFlight?.();
    };
  }, [request, retryNonce]);

  const current =
    request && completed?.request === request ? completed : undefined;
  return {
    results: current?.ok ? current.result : undefined,
    staleResults:
      request && completed && completed.request !== request && completed.ok
        ? completed.result
        : undefined,
    loading: Boolean(request && !current),
    failed: Boolean(current && !current.ok),
    retry,
  };
}
