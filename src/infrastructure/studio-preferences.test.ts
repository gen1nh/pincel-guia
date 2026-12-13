import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import pt from '../domain/locales/pt.json';
import { mergeLocaleDictionary } from './studio-preferences';

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (Array.isArray(obj)) {
    return obj.flatMap((item, idx) => collectKeys(item, `${prefix}[${idx}]`));
  }
  if (obj && typeof obj === 'object') {
    return Object.keys(obj as Record<string, unknown>)
      .sort()
      .flatMap((key) =>
        collectKeys(
          (obj as Record<string, unknown>)[key],
          prefix ? `${prefix}.${key}` : key,
        ),
      );
  }
  return [prefix];
}

describe('studio-preferences locales', () => {
  it('merges cached/partial dictionaries over Portuguese defaults without crashing', () => {
    const partialEn = {
      nav: { home: 'Home' },
      home: { heroLine1: 'Paint your' },
    };
    const merged = mergeLocaleDictionary(
      pt as unknown as Record<string, unknown>,
      partialEn,
    ) as unknown as typeof pt;

    expect(merged.nav.home).toBe('Home');
    expect(merged.nav.academy).toBe(pt.nav.academy);
    expect(merged.home.heroLine1).toBe('Paint your');
    expect(merged.budgetFull.archiveConfirmTitle).toBe(
      pt.budgetFull.archiveConfirmTitle,
    );
  });

  it('keeps en.json and es.json 100% key-synchronized with pt.json', () => {
    const en = JSON.parse(readFileSync('public/locales/en.json', 'utf8'));
    const es = JSON.parse(readFileSync('public/locales/es.json', 'utf8'));

    const ptKeys = collectKeys(pt);
    const enKeys = collectKeys(en);
    const esKeys = collectKeys(es);

    expect(enKeys).toEqual(ptKeys);
    expect(esKeys).toEqual(ptKeys);
  });
});
