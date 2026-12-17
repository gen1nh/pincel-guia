import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { currencyFormatterFor, defaultLocale, formatShortDate } from './i18n';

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

/**
 * Glossary: one displayed name per concept in every dictionary.
 * Canonical pt: Misturar tintas · Encontrar cores · Estúdio IA ·
 * Pintura 2D & 3D · Laboratório · Meu ateliê · Minhas tintas ·
 * Quero comprar · Orçamento · Backup completo · Roadmap interativo ·
 * Fichas e etapas de pintura · Buscar no Pincel Guia.
 */
describe('glossary (one name per concept)', () => {
  const banned =
    /misturador|mezclador|estilos com ia|est[úu]dio 3d|laborat[óo]rio de cor|calcular or[çc]amento|calcular presupuesto|[áa]rvore geneal[óo]gica|[áa]rbol geneal[óo]gico|genealogical|color lab|project quote/i;
  const dictionaries = {
    pt: defaultLocale,
    en: JSON.parse(readFileSync('public/locales/en.json', 'utf8')),
    es: JSON.parse(readFileSync('public/locales/es.json', 'utf8')),
  } as Record<string, typeof defaultLocale>;

  it('no dictionary uses a retired name', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const [key, text] of flatten(
        dictionary as unknown as Record<string, unknown>,
      )) {
        expect(text, `${language}:${key}`).not.toMatch(banned);
      }
    }
  });

  it('hub, menu and page titles share the canonical names', () => {
    const canonical = {
      pt: {
        lab: 'Misturar tintas',
        colors: 'Encontrar cores',
        ai: 'Estúdio IA',
        cel: 'Pintura 2D & 3D',
        atelier: 'Meu ateliê',
        inventory: 'Minhas tintas',
        wishlist: 'Quero comprar',
        costs: 'Orçamento',
        backup: 'Backup completo',
        laboratory: 'Laboratório',
        roadmap: 'Roadmap interativo',
      },
      en: {
        lab: 'Mix paints',
        colors: 'Find colors',
        ai: 'AI Studio',
        cel: '2D & 3D Painting',
        atelier: 'My studio',
        inventory: 'My paints',
        wishlist: 'Wishlist',
        costs: 'Quote',
        backup: 'Full backup',
        laboratory: 'Laboratory',
        roadmap: 'Interactive Roadmap',
      },
      es: {
        lab: 'Mezclar pinturas',
        colors: 'Encontrar colores',
        ai: 'Estudio IA',
        cel: 'Pintura 2D & 3D',
        atelier: 'Mi taller',
        inventory: 'Mis pinturas',
        wishlist: 'Quiero comprar',
        costs: 'Presupuesto',
        backup: 'Copia de seguridad completa',
        laboratory: 'Laboratorio',
        roadmap: 'Roadmap interactivo',
      },
    } as const;
    for (const [language, names] of Object.entries(canonical)) {
      const t = dictionaries[language]!;
      expect(t.shortcuts.lab.title, language).toBe(names.lab);
      expect(t.pages.mixer.title, language).toBe(names.lab);
      expect(t.shortcuts.colors.title, language).toBe(names.colors);
      expect(t.pages.colorTools.title, language).toBe(names.colors);
      expect(t.shortcuts.ai.title, language).toBe(names.ai);
      expect(t.pages.aiStyles.title, language).toBe(names.ai);
      expect(t.shortcuts.cel.title, language).toBe(names.cel);
      expect(t.pages.celShading.title, language).toBe(names.cel);
      expect(t.shortcuts.atelier.title, language).toBe(names.atelier);
      expect(t.pages.atelier.title, language).toBe(names.atelier);
      expect(t.shortcuts.inventory.title, language).toBe(names.inventory);
      expect(t.shortcuts.wishlist.title, language).toBe(names.wishlist);
      expect(t.wishlist.tabWishlist, language).toBe(names.wishlist);
      expect(t.shortcuts.costs.title, language).toBe(names.costs);
      expect(t.pages.budget.title, language).toBe(names.costs);
      expect(t.nav.costs, language).toBe(names.costs);
      expect(t.shortcuts.backup.title, language).toBe(names.backup);
      expect(t.nav.laboratoryFull, language).toBe(names.laboratory);
      expect(t.pages.laboratory.title, language).toBe(names.laboratory);
      expect(t.academy.roadmapTitle, language).toBe(names.roadmap);
      expect(t.academyExtra.modules.roadmap.title, language).toBe(
        names.roadmap,
      );
      expect(t.academy.searchNoResults, language).not.toMatch(/academia/i);
    }
  });
});
