import {
  parseCatalogWithReport,
  type CatalogPaint,
} from '../domain/color/catalog';

export type CatalogLoadResult = {
  paints: CatalogPaint[];
  /** Rows/chunks quarantined instead of failing the whole catalog. */
  rejectedCount: number;
};

export type CatalogLoadOptions = {
  /** Per-attempt timeout. Defaults to 15s. */
  timeoutMs?: number;
  /** Extra attempts after the first failure. Defaults to 2. */
  retries?: number;
  /** External cancellation (component unmount, explicit abort). */
  signal?: AbortSignal;
  /** Test seam / alternate catalog URL. */
  url?: string;
};

const defaultTimeoutMs = 15_000;
const defaultRetries = 2;

let pending: Promise<CatalogLoadResult> | undefined;
let cached: CatalogLoadResult | undefined;

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('Catalog load aborted'));
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason ?? new Error('Catalog load aborted'));
      },
      { once: true },
    );
  });
}

async function fetchCatalogOnce(
  url: string,
  timeoutMs: number,
  externalSignal?: AbortSignal,
): Promise<CatalogLoadResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Catalog load timed out'));
  }, timeoutMs);
  const forwardAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) forwardAbort();
  else externalSignal?.addEventListener('abort', forwardAbort, { once: true });
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`Catalog unavailable (HTTP ${response.status})`);
    }
    const data: unknown = await response.json();
    if (!Array.isArray(data)) throw new Error('Invalid catalog');
    const paints: CatalogPaint[] = [];
    let rejectedCount = 0;
    for (const chunk of data) {
      // Quarantine: one malformed brand/row must not take the whole
      // catalog (and the person's saved selection view) down with it.
      try {
        const report = parseCatalogWithReport(chunk);
        paints.push(...report.paints);
        rejectedCount += report.rejected.length;
      } catch {
        rejectedCount += 1;
      }
    }
    if (!paints.length) throw new Error('Invalid catalog');
    return { paints, rejectedCount };
  } catch (error) {
    if (timedOut) throw new Error('Catalog load timed out');
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener('abort', forwardAbort);
  }
}

async function fetchCatalogWithRetry(
  options: CatalogLoadOptions,
): Promise<CatalogLoadResult> {
  const url = options.url ?? `${import.meta.env.BASE_URL}catalog.json`;
  const timeoutMs = options.timeoutMs ?? defaultTimeoutMs;
  const retries = Math.max(0, options.retries ?? defaultRetries);
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      return await fetchCatalogOnce(url, timeoutMs, options.signal);
    } catch (error) {
      lastError = error;
      if (options.signal?.aborted) throw error;
      if (attempt < retries) {
        await delay(300 * 3 ** attempt, options.signal);
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Catalog unavailable');
}

/**
 * Shared catalog load: concurrent consumers share one request, a
 * successful result is cached for the session, and a failure clears
 * the pending slot so an explicit retry can recover every consumer
 * together.
 */
export function loadCatalog(
  options: CatalogLoadOptions = {},
): Promise<CatalogLoadResult> {
  if (cached && !options.url && !options.signal) {
    return Promise.resolve(cached);
  }
  if (pending && !options.url && !options.signal) return pending;
  const request = fetchCatalogWithRetry(options)
    .then((result) => {
      if (!options.url) cached = result;
      return result;
    })
    .catch((error: unknown) => {
      if (pending === request) pending = undefined;
      throw error;
    });
  if (!options.url && !options.signal) pending = request;
  return request;
}

/** Drop the cached catalog so the next loadCatalog() refetches. */
export function resetCatalogCache() {
  pending = undefined;
  cached = undefined;
}
