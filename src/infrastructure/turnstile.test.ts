import { describe, expect, it } from 'vitest';
import { resolveTurnstileSiteKey } from './turnstile';

describe('resolveTurnstileSiteKey', () => {
  it('treats missing or blank site keys as not configured', () => {
    expect(resolveTurnstileSiteKey(undefined)).toBeNull();
    expect(resolveTurnstileSiteKey('')).toBeNull();
    expect(resolveTurnstileSiteKey('   ')).toBeNull();
  });

  it('trims a configured public site key', () => {
    expect(resolveTurnstileSiteKey('  0x4AAAAAAA  ')).toBe('0x4AAAAAAA');
  });
});
