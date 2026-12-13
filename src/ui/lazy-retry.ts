import { lazy, type ComponentType } from 'react';

const chunkReloadStorageKey = 'minipaint:chunk-reload:v1';
const reloadCooldownMs = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk [\w-]+ failed|ChunkLoadError/i.test(
    message,
  );
}

/**
 * Retries a failed code-split module import once by reloading the page if a new
 * deploy replaced hashed chunk filenames while the tab was already open.
 */
export async function importWithChunkReload<T>(
  importer: () => Promise<T>,
  options: { reload?: () => void; now?: number } = {},
): Promise<T> {
  try {
    return await importer();
  } catch (error) {
    if (!isChunkLoadError(error) || typeof window === 'undefined') {
      throw error;
    }
    const now = options.now ?? Date.now();
    const currentUrl = window.location.pathname + window.location.search;
    try {
      const raw = sessionStorage.getItem(chunkReloadStorageKey);
      const parsed = raw
        ? (JSON.parse(raw) as { url?: string; at?: number })
        : null;
      const recentlyRetried =
        parsed?.url === currentUrl &&
        typeof parsed.at === 'number' &&
        now - parsed.at < reloadCooldownMs;
      if (!recentlyRetried) {
        sessionStorage.setItem(
          chunkReloadStorageKey,
          JSON.stringify({ url: currentUrl, at: now }),
        );
        if (options.reload) {
          options.reload();
        } else {
          window.location.reload();
        }
        return await new Promise<T>(() => {});
      }
    } catch {
      // sessionStorage unavailable; let ErrorBoundary handle cleanly.
    }
    throw error;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>,
) {
  return lazy(() => importWithChunkReload(importer));
}
