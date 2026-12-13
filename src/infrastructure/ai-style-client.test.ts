import { describe, expect, it, vi } from 'vitest';
import {
  generateAiStyleImage,
  validateAiWorkerUrl,
} from './ai-style-client';

describe('ai-style-client', () => {
  it('enforces HTTPS for remote workers and allows HTTP only on localhost', () => {
    expect(() => validateAiWorkerUrl('http://example.com/ai')).toThrow(RangeError);
    expect(validateAiWorkerUrl('https://pincel-guia.workers.dev').protocol).toBe(
      'https:',
    );
    expect(validateAiWorkerUrl('http://127.0.0.1:8787').protocol).toBe('http:');
  });

  it('aborts cleanly on timeout', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation((_url, init) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      });

    await expect(
      generateAiStyleImage({
        workerUrl: 'https://pincel-guia.workers.dev',
        imageBase64: 'AAAA',
        styleId: 'cel-shading',
        timeoutMs: 25,
      }),
    ).rejects.toThrow(/tempo limite/i);

    fetchSpy.mockRestore();
  });
});
