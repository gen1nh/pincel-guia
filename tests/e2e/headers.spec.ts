import { expect, test } from '@playwright/test';

// O preview de E2E aplica o vercel.json sobre o build (preview-vercel.mjs),
// então estes headers são os mesmos declarados para produção.
test('headers de segurança e CSP do vercel.json são servidos', async ({
  request,
}) => {
  const response = await request.get('/');
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['x-frame-options']).toBe('SAMEORIGIN');
  const csp = headers['content-security-policy'] ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain('https://challenges.cloudflare.com');
});

test('redirect permanente e cache de assets do vercel.json', async ({
  request,
}) => {
  const redirect = await request.get('/custos-de-materiais', {
    maxRedirects: 0,
  });
  expect(redirect.status()).toBe(308);
  expect(redirect.headers()['location']).toBe('/orcamento');

  const home = await request.get('/');
  const asset = (await home.text()).match(/\/assets\/[^"']+\.js/)?.[0];
  expect(asset).toBeTruthy();
  const assetResponse = await request.get(asset!);
  expect(assetResponse.headers()['cache-control']).toContain('immutable');
});
