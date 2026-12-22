import { useEffect, useState, useSyncExternalStore } from 'react';
import type { CatalogPaint } from '../domain/color/catalog';
import { loadCatalog, resetCatalogCache } from './catalog-loader';
import { migrateAllPaintSelections } from './use-owned-paints';

export type CatalogSnapshot = {
  paints: CatalogPaint[];
  brands: string[];
  /**
   * Legacy human-readable status kept for existing CatalogStatus
   * consumers. New UI should branch on loading/error instead so a
   * catalog failure never looks like an empty stock.
   */
  status: string;
  retry?: () => void;
  loading: boolean;
  error: string | null;
  /** Catalog rows quarantined by the parser during load. */
  rejectedCount: number;
  ready: boolean;
};

const loadingSnapshot: CatalogSnapshot = {
  paints: [],
  brands: [],
  status: 'Carregando catálogo…',
  loading: true,
  error: null,
  rejectedCount: 0,
  ready: false,
};

const listeners = new Set<() => void>();
let snapshot: CatalogSnapshot = loadingSnapshot;
let started = false;

function publish(next: CatalogSnapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}

function request() {
  if (started) return;
  started = true;
  publish(loadingSnapshot);
  void loadCatalog().then(
    ({ paints, rejectedCount }) => {
      // Catalog available: migrate legacy owned/wishlist keys to
      // stable ids (lossless) before consumers resolve selections.
      migrateAllPaintSelections(paints);
      publish({
        paints,
        brands: [...new Set(paints.map((paint) => paint.brand))].sort(),
        status: '',
        loading: false,
        error: null,
        rejectedCount,
        ready: true,
      });
    },
    (error: unknown) => {
      started = false;
      publish({
        paints: [],
        brands: [],
        status: 'Catálogo indisponível',
        retry: retryCatalog,
        loading: false,
        error: error instanceof Error ? error.message : 'Catalog unavailable',
        rejectedCount: 0,
        ready: false,
      });
    },
  );
}

/** Explicit retry: drop the failed/cached load and fetch again. */
export function retryCatalog() {
  resetCatalogCache();
  started = false;
  request();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const getSnapshot = () => snapshot;
const getInactiveSnapshot = () => loadingSnapshot;
const subscribeInactive = () => () => {};

export function useCatalog(enabled = true): CatalogSnapshot {
  const state = useSyncExternalStore(
    enabled ? subscribe : subscribeInactive,
    enabled ? getSnapshot : getInactiveSnapshot,
    getInactiveSnapshot,
  );
  useEffect(() => {
    if (enabled && !getSnapshot().ready && !getSnapshot().error) request();
  }, [enabled]);
  return state;
}

/**
 * Catalog for secondary complements (nearest paint, palette actions):
 * the fetch and parse of ~4,700 paints wait for browser idle so they
 * never compete with the tool's main action during first paint.
 * Primary catalog screens keep using useCatalog() directly.
 *
 * `immediate` is reactive: pass true once the catalog becomes the
 * person's actual task (a catalog-first tab, a chosen color, a name
 * search) and the load starts right away instead of waiting for idle.
 */
export function useCatalogWhenIdle(immediate = false): CatalogSnapshot {
  const [idleEnabled, setIdleEnabled] = useState(false);
  const enabled = immediate || idleEnabled;
  useEffect(() => {
    if (enabled) return;
    let idleId: number | undefined;
    let timer: number | undefined;
    const enable = () => setIdleEnabled(true);
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(enable, { timeout: 1500 });
    } else {
      timer = window.setTimeout(enable, 250);
    }
    return () => {
      if (idleId !== undefined) window.cancelIdleCallback(idleId);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [enabled]);
  return useCatalog(enabled);
}
