import { describe, expect, it } from 'vitest';
import { defaultLocale } from '../domain/i18n';
import { mergeLocaleDictionary } from './studio-preferences';

describe('mergeLocaleDictionary', () => {
  it('preserves missing nested keys from defaultLocale when a cached locale is partial', () => {
    const partialEn = {
      nav: { home: 'Home' },
      home: { heroLine1: 'Paint your' },
    };

    const merged = mergeLocaleDictionary(
      defaultLocale as unknown as Record<string, unknown>,
      partialEn,
    ) as unknown as typeof defaultLocale;

    expect(merged.nav.home).toBe('Home');
    expect(merged.nav.academy).toBe(defaultLocale.nav.academy);
    expect(merged.home.heroLine1).toBe('Paint your');
    expect(merged.celShading.theaterModeBtn).toBe(
      defaultLocale.celShading.theaterModeBtn,
    );
    expect(merged.budgetFull.clearBudget).toBe(
      defaultLocale.budgetFull.clearBudget,
    );
  });

  it('ignores mismatched types such as an object overwriting an array', () => {
    const malformed = {
      a11y: {
        shortcuts: { broken: true },
      },
    };

    const merged = mergeLocaleDictionary(
      defaultLocale as unknown as Record<string, unknown>,
      malformed,
    ) as unknown as typeof defaultLocale;

    expect(Array.isArray(merged.a11y.shortcuts)).toBe(true);
    expect(merged.a11y.shortcuts).toEqual(defaultLocale.a11y.shortcuts);
  });
});
