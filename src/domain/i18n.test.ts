import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  currencyFormatterFor,
  defaultLocale,
  formatShortDate,
} from './i18n';

/**
 * Dictionary parity: en/es are fetched at runtime and deep-merged over
 * the pt fallback, so a missing key silently shows Portuguese. This
 * test fails instead — every pt key must exist in en/es with the same
 * {placeholder} set, and no extra keys may drift in.
 */
function flatten(
  value: Record<string, unknown>,
  prefix = '',
): Map<string, string> {
  const out = new Map<string, string>();
  for (const [key, entry] of Object.entries(value)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (entry && typeof entry === 'object') {
      for (const [nested, text] of flatten(
        entry as Record<string, unknown>,
        path,
      )) {
        out.set(nested, text);
      }
    } else {
      out.set(path, String(entry));
    }
  }
  return out;
}

const placeholders = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

const pt = flatten(defaultLocale as unknown as Record<string, unknown>);

describe('i18n dictionary parity', () => {
  it.each(['en', 'es'])('%s matches pt keys and placeholders', (language) => {
    const dictionary = flatten(
      JSON.parse(
        readFileSync(`public/locales/${language}.json`, 'utf8'),
      ) as Record<string, unknown>,
    );
    expect([...dictionary.keys()].sort()).toEqual([...pt.keys()].sort());
    for (const [key, text] of pt) {
      expect(placeholders(dictionary.get(key) ?? ''), key).toEqual(
        placeholders(text),
      );
      expect(dictionary.get(key)?.trim(), key).not.toBe('');
    }
  });

  it('currency and dates follow the UI language, amounts stay BRL', () => {
    expect(currencyFormatterFor('pt').format(1234.5)).toContain('1.234,50');
    expect(currencyFormatterFor('en').format(1234.5)).toContain('1,234.50');
    expect(currencyFormatterFor('es').format(1234.5)).toContain('1234,50');
    const date = new Date(2026, 11, 5);
    expect(formatShortDate(date, 'pt')).toBe('05/12/2026');
    expect(formatShortDate(date, 'es')).toBe('05/12/2026');
    expect(formatShortDate(date, 'en')).toBe('12/05/2026');
  });
});
