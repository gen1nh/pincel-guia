import {
  calculatePaint,
  type PaintCalculation,
  type PaintWorkerMessage,
  type PaintWorkerReply,
  type PoolRef,
  type WirePaintCalculation,
} from './paint-calculation';
import type { CatalogPaint } from '../../domain/color/catalog';

/**
 * Persistent mix-search worker. Paint pools (catalog, owned, selected)
 * are cached by id so repeated calculations do not re-clone thousands
 * of paints; superseded requests are skipped when a cancel arrives
 * before they start. The hook also ignores stale replies by id.
 */

const MAX_POOLS = 10;
const pools = new Map<number, CatalogPaint[]>();
const cancelled = new Set<number>();

function cachePool(poolId: number, paints: CatalogPaint[]) {
  pools.delete(poolId);
  pools.set(poolId, paints);
  while (pools.size > MAX_POOLS) {
    const oldest = pools.keys().next().value;
    if (oldest === undefined) break;
    pools.delete(oldest);
  }
}

function resolvePool(
  value: CatalogPaint[] | PoolRef | undefined,
): CatalogPaint[] {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  const cached = pools.get(value.__pool);
  if (!cached) throw new Error('Paint pool not cached in worker');
  pools.delete(value.__pool);
  pools.set(value.__pool, cached);
  return cached;
}

function resolveRequest(wire: WirePaintCalculation): PaintCalculation {
  const { paints, owned, catalog, ...rest } = wire;
  return {
    ...rest,
    ...(paints !== undefined ? { paints: resolvePool(paints) } : {}),
    ...(owned !== undefined ? { owned: resolvePool(owned) } : {}),
    ...(catalog !== undefined ? { catalog: resolvePool(catalog) } : {}),
  } as PaintCalculation;
}

self.onmessage = ({ data }: MessageEvent<PaintWorkerMessage>) => {
  if (data.kind === 'pool') {
    cachePool(data.poolId, data.paints);
    return;
  }
  if (data.kind === 'cancel') {
    cancelled.add(data.id);
    return;
  }
  const { id } = data;
  if (cancelled.delete(id)) return;
  let reply: PaintWorkerReply;
  try {
    reply = {
      id,
      ok: true,
      result: calculatePaint(resolveRequest(data.request)),
    };
  } catch (error) {
    reply = {
      id,
      ok: false,
      error: error instanceof Error ? error.message : 'Calculation failed',
    };
  }
  self.postMessage(reply);
};
