import { describe, expect, it, vi } from 'vitest';
import worker, {
  fitFluxDimensions,
  isAllowedOrigin,
  isNonRetryableAiError,
} from './worker.js';

const TINY_JPEG_B64 = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
  0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
]).toString('base64');

function createRateLimiterStub(limit) {
  let count = 0;
  return {
    idFromName: (ip) => ip,
    get: () => ({
      fetch: async () => {
        if (count >= limit) {
          return Response.json({ allowed: false, retryAfter: 120 });
        }
        count += 1;
        return Response.json({ allowed: true, retryAfter: 0 });
      },
    }),
  };
}

describe('Cloudflare AI Worker security and dimension rules', () => {
  it('allows only exact listed origins and rejects *.vercel.app spoofs', () => {
    const allowed = ['https://pincel-guia.vercel.app'];
    expect(isAllowedOrigin('https://pincel-guia.vercel.app', allowed)).toBe(true);
    expect(isAllowedOrigin('https://attacker.vercel.app', allowed)).toBe(false);
    expect(isAllowedOrigin('', allowed)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', allowed, false)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5173', allowed, true)).toBe(true);
  });

  it('rejects disallowed or missing origins with 403 before calling AI', async () => {
    const aiRun = vi.fn();
    const req = new Request('https://worker.example/', {
      method: 'POST',
      headers: {
        Origin: 'https://fake-pincel.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ styleId: 'cel-shading', imageBase64: TINY_JPEG_B64 }),
    });

    const res = await worker.fetch(req, {
      AI: { run: aiRun },
      ALLOWED_ORIGINS: 'https://pincel-guia.vercel.app',
    });

    expect(res.status).toBe(403);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(aiRun).not.toHaveBeenCalled();
  });

  it('rejects oversized requests with 413 before parsing or calling AI', async () => {
    const aiRun = vi.fn();
    const req = new Request('https://worker.example/', {
      method: 'POST',
      headers: {
        Origin: 'https://pincel-guia.vercel.app',
        'Content-Type': 'application/json',
        'Content-Length': String(3_000_000),
      },
      body: '{}',
    });

    const res = await worker.fetch(req, {
      AI: { run: aiRun },
      ALLOWED_ORIGINS: 'https://pincel-guia.vercel.app',
    });

    expect(res.status).toBe(413);
    expect(aiRun).not.toHaveBeenCalled();
  });

  it('enforces Turnstile token when TURNSTILE_SECRET is configured', async () => {
    const aiRun = vi.fn().mockResolvedValue({ image: 'ok' });
    const reqNoToken = new Request('https://worker.example/', {
      method: 'POST',
      headers: {
        Origin: 'https://pincel-guia.vercel.app',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        styleId: 'cel-shading',
        imageBase64: TINY_JPEG_B64,
        width: 512,
        height: 512,
      }),
    });

    const blocked = await worker.fetch(reqNoToken, {
      AI: { run: aiRun },
      ALLOWED_ORIGINS: 'https://pincel-guia.vercel.app',
      TURNSTILE_SECRET: 'secret-key',
    });
    expect(blocked.status).toBe(403);
    expect(aiRun).not.toHaveBeenCalled();
  });

  it('counts failed AI attempts toward the rate limit and stops fallback on quota errors', async () => {
    const aiRun = vi
      .fn()
      .mockRejectedValue(new Error('4006 daily allocation of 10,000 neurons exceeded'));
    const limiter = createRateLimiterStub(2);
    const makeReq = () =>
      new Request('https://worker.example/', {
        method: 'POST',
        headers: {
          Origin: 'https://pincel-guia.vercel.app',
          'CF-Connecting-IP': '198.51.100.1',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          styleId: 'cel-shading',
          imageBase64: TINY_JPEG_B64,
          width: 768,
          height: 512,
        }),
      });

    const env = {
      AI: { run: aiRun },
      RATE_LIMITER: limiter,
      ALLOWED_ORIGINS: 'https://pincel-guia.vercel.app',
      HOURLY_LIMIT: '2',
    };

    const res1 = await worker.fetch(makeReq(), env);
    expect(res1.status).toBe(429);
    // Must not fall back to flux-2-klein-4b on quota failure
    expect(aiRun).toHaveBeenCalledTimes(1);

    const res2 = await worker.fetch(makeReq(), env);
    expect(res2.status).toBe(429);
    expect(aiRun).toHaveBeenCalledTimes(2);

    // 3rd request is blocked by rate limiter before touching env.AI
    const res3 = await worker.fetch(makeReq(), env);
    expect(res3.status).toBe(429);
    expect(aiRun).toHaveBeenCalledTimes(2);
    expect(isNonRetryableAiError('4006 quota exceeded')).toBe(true);
  });

  it('preserves aspect ratio for landscape, portrait, panoramic, and square photos', () => {
    const landscape = fitFluxDimensions(768, 512);
    expect(landscape.width / landscape.height).toBeCloseTo(768 / 512, 1);
    expect(landscape).toEqual({ width: 640, height: 432 });

    const portrait = fitFluxDimensions(512, 768);
    expect(portrait.width / portrait.height).toBeCloseTo(512 / 768, 1);
    expect(portrait).toEqual({ width: 432, height: 640 });

    const panoramic = fitFluxDimensions(1200, 400);
    expect(panoramic.width / panoramic.height).toBeCloseTo(3, 1);
    expect(panoramic).toEqual({ width: 768, height: 256 });

    const square = fitFluxDimensions(1024, 1024);
    expect(square).toEqual({ width: 640, height: 640 });
  });
});
