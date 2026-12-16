import { describe, expect, it, vi } from 'vitest';
import {
  generateAiStyleImage,
  type AiStyleError,
  validateAiWorkerUrl,
} from './ai-style-client';

describe('ai-style-client', () => {
  it('enforces HTTPS for remote workers and allows HTTP only on localhost', () => {
    expect(() => validateAiWorkerUrl('http://example.com/ai')).toThrow(
      RangeError,
    );
    expect(
      validateAiWorkerUrl('https://pincel-guia.workers.dev').protocol,
    ).toBe('https:');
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

  it('sends the Turnstile token and surfaces turnstile_failed codes', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ image: 'aGVsbG8=' }))
      .mockResolvedValueOnce(
        Response.json(
          { error: 'token expirado', code: 'turnstile_failed' },
          { status: 403 },
        ),
      );
    try {
      await generateAiStyleImage({
        workerUrl: 'https://pincel-guia.workers.dev',
        imageBase64: 'AAAA',
        styleId: 'cel-shading',
        turnstileToken: 'token-123',
      });
      const init = fetchSpy.mock.calls[0]?.[1];
      expect(
        (init?.headers as Record<string, string>)['X-Turnstile-Token'],
      ).toBe('token-123');
      expect(JSON.parse(String(init?.body)).turnstileToken).toBe('token-123');

      await expect(
        generateAiStyleImage({
          workerUrl: 'https://pincel-guia.workers.dev',
          imageBase64: 'AAAA',
          styleId: 'cel-shading',
          turnstileToken: 'stale',
        }),
      ).rejects.toMatchObject({
        code: 'turnstile_failed',
      } satisfies Partial<AiStyleError>);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
