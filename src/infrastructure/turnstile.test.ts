import { describe, expect, it } from 'vitest';
import {
  resolveTurnstileSiteKey,
  turnstileLanguageFor,
} from './turnstile';

describe('resolveTurnstileSiteKey', () => {
  it('treats missing or blank site keys as not configured', () => {
    expect(resolveTurnstileSiteKey(undefined)).toBeNull();
    expect(resolveTurnstileSiteKey('')).toBeNull();
    expect(resolveTurnstileSiteKey('   ')).toBeNull();
  });

  it('uses a Turnstile-supported language code (no pt-BR warning)', () => {
    expect(turnstileLanguageFor('pt')).toBe('pt-br');
    expect(turnstileLanguageFor('en')).toBe('en');
    expect(turnstileLanguageFor('es')).toBe('es');
  });

  it('trims a configured public site key', () => {
    expect(resolveTurnstileSiteKey('  0x4AAAAAAA  ')).toBe('0x4AAAAAAA');
  });
});
