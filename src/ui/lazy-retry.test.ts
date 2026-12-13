import { describe, expect, it, vi } from 'vitest';
import { importWithChunkReload, isChunkLoadError } from './lazy-retry';

describe('lazy-retry chunk recovery', () => {
  it('detects dynamic import and chunk load errors across browsers', () => {
    expect(
      isChunkLoadError(
        new TypeError('Failed to fetch dynamically imported module: /assets/x.js'),
      ),
    ).toBe(true);
    expect(
      isChunkLoadError(new Error('Loading chunk abc123 failed')),
    ).toBe(true);
    expect(isChunkLoadError(new Error('Normal validation error'))).toBe(false);
  });

  it('triggers a reload on first stale chunk failure in a browser window', async () => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'window', {
      value: { location: { pathname: '/orcamento', search: '', reload: vi.fn() } },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'sessionStorage', {
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
      configurable: true,
    });

    const reloadSpy = vi.fn();
    const pending = importWithChunkReload(
      () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
      { reload: reloadSpy, now: 1000 },
    );

    await vi.waitFor(() => {
      expect(reloadSpy).toHaveBeenCalledTimes(1);
    });
    void pending;

    // Subsequent failure within cooldown surfaces to ErrorBoundary instead of looping.
    await expect(
      importWithChunkReload(
        () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
        { reload: reloadSpy, now: 5000 },
      ),
    ).rejects.toThrow(/dynamically imported module/);
  });
});
