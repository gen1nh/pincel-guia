import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  requestStudioPersistence,
  resetPersistenceProbeForTests,
} from './storage-persist';

describe('requestStudioPersistence', () => {
  beforeEach(() => {
    resetPersistenceProbeForTests();
  });

  it('invokes navigator.storage.persist once and surfaces warning once when denied', async () => {
    const persist = vi.fn().mockResolvedValue(false);
    const persisted = vi.fn().mockResolvedValue(false);
    Object.defineProperty(globalThis, 'navigator', {
      value: { storage: { persist, persisted } },
      configurable: true,
    });
    const warn = vi.fn();

    expect(await requestStudioPersistence(warn)).toBe(false);
    expect(await requestStudioPersistence(warn)).toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('skips prompt when browser already reports persistent storage', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    const persisted = vi.fn().mockResolvedValue(true);
    Object.defineProperty(globalThis, 'navigator', {
      value: { storage: { persist, persisted } },
      configurable: true,
    });
    const warn = vi.fn();

    expect(await requestStudioPersistence(warn)).toBe(true);
    expect(persist).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
