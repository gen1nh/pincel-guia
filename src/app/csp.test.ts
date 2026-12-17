import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_AI_WORKER_URL } from '../domain/site-config';

// Inventário do connect-src (17/12/2026), conferido no código:
// - 'self': catálogo, locales, OCR local (/ocr), fontes e artwork próprios
// - blob:/data:: fotos locais, workers e downloads gerados no navegador
// - *.workers.dev: Worker de IA padrão (DEFAULT_AI_WORKER_URL) e Workers
//   próprios do usuário nesse domínio; URL customizada fora dele é
//   bloqueada pela CSP de propósito (antes qualquer https: passava)
// - challenges.cloudflare.com: Turnstile (script + verificação)
// - huggingface.co + cdn-lfs/cas-bridge: download do modelo Xenova/modnet
//   do @huggingface/transformers (remoteHost padrão + redirect do arquivo)
const expectedConnectSrc = [
  "'self'",
  'blob:',
  'data:',
  'https://*.workers.dev',
  'https://challenges.cloudflare.com',
  'https://huggingface.co',
  'https://cdn-lfs.huggingface.co',
  'https://cas-bridge.xethub.hf.co',
];

type VercelConfig = {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as VercelConfig;
const csp =
  vercel.headers
    .flatMap((rule) => rule.headers)
    .find((header) => header.key === 'Content-Security-Policy')?.value ?? '';
const directives = Object.fromEntries(
  csp
    .split(';')
    .map((part) => part.trim().split(/\s+/))
    .filter(([name]) => name)
    .map(([name, ...values]) => [name, values]),
);

describe('CSP do vercel.json', () => {
  it('connect-src é exatamente o inventário, sem https: amplo', () => {
    expect(directives['connect-src']).toEqual(expectedConnectSrc);
  });

  it('Worker de IA padrão está coberto pelo connect-src', () => {
    const host = new URL(DEFAULT_AI_WORKER_URL).hostname;
    expect(host.endsWith('.workers.dev')).toBe(true);
  });

  it('fontes e imagens externas continuam restritas', () => {
    expect(directives['font-src']).toEqual(["'self'", 'data:']);
    expect(directives['img-src']).not.toContain('https:');
    expect(directives['script-src']).not.toContain("'unsafe-inline'");
    expect(directives['script-src']).not.toContain("'unsafe-eval'");
  });
});
