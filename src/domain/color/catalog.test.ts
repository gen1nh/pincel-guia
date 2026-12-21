import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  legacyPaintKey,
  paintId,
  paintKey,
  parseCatalog,
  parseCatalogWithReport,
  resolveLegacyPaintIds,
  searchCatalog,
} from './catalog';

describe('catalog', () => {
  it('searches names and codes without accents', () => {
    const p = parseCatalog({
      brand: 'Acrilex',
      rows: [['Azul Céu', '123', 'Fosca', '#abcdef']],
    });
    expect(searchCatalog(p, 'ceu 123')).toEqual(p);
  });

  it('builds stable paint ids from brand, range, code, name and hex', () => {
    const black = {
      brand: 'Vallejo',
      range: 'Model Color',
      code: '70.950',
      name: 'Black',
      hex: '#000000',
    };
    expect(paintId(black)).toBe(
      'paint:["Vallejo","Model Color","70.950","Black","#000000"]',
    );
    expect(paintKey(black)).toBe(paintId(black));
    // A reused code with a different name/hex never collides.
    expect(paintId({ ...black, name: 'Black Grey', hex: '#222222' })).not.toBe(
      paintId(black),
    );
    // The legacy key is preserved verbatim for migration.
    expect(legacyPaintKey(black)).toBe('["Vallejo","Model Color","70.950"]');
    expect(
      legacyPaintKey({
        brand: 'Acrilex',
        range: 'Fosca',
        code: '',
        name: 'Preto',
      }),
    ).toBe('["Acrilex","Fosca","Preto"]');
  });

  it('ranks exact and prefix name/code matches ahead of substring matches', () => {
    const paints = parseCatalog({
      brand: 'Vallejo',
      rows: [
        ['Dark Reddish Brown', '70900', 'Model Color', '#442211'],
        ['Sacred White', '70901', 'Model Color', '#eeeeee'],
        ['Red Fire', '70908', 'Model Color', '#ee2211'],
        ['Carmine Red', '70909', 'Model Color', '#cc1122'],
        ['Red', '70910', 'Model Color', '#ff0000'],
      ],
    });
    const results = searchCatalog(paints, 'Red');
    expect(results.map((item) => item.name)).toEqual([
      'Red',
      'Red Fire',
      'Carmine Red',
      'Dark Reddish Brown',
      'Sacred White',
    ]);
    expect(searchCatalog(paints, '70909').map((item) => item.code)).toEqual([
      '70909',
    ]);
  });

  it('quarantines invalid rows instead of failing the whole catalog', () => {
    const report = parseCatalogWithReport({
      brand: 'Test',
      source: 'https://example.test/paints.md',
      sourceBlob: 'abc123',
      rows: [
        ['Good Red', '1', 'Base', '#ff0000'],
        ['Bad Hex', '2', 'Base', 'bad'],
        ['Short Row', '3'],
        ['', '4', 'Base', '#00ff00'],
        ['Old Blue', '5', 'Foundation (discontinued)', '#0000ff'],
        ['Good Red', '1', 'Base', '#ff0000'],
      ],
    });
    expect(report.paints).toHaveLength(3);
    expect(report.rejected).toHaveLength(3);
    expect(report.rejected.map((row) => row.index)).toEqual([1, 2, 3]);
    // Provenance is preserved on every paint.
    for (const paint of report.paints) {
      expect(paint.source).toBe('https://example.test/paints.md');
      expect(paint.sourceBlob).toBe('abc123');
      expect(paint.hexConfidence).toBe('community');
      expect(paint.id).toBeDefined();
    }
    expect(report.paints[1]?.discontinued).toBe(true);
    expect(report.paints[0]?.discontinued).toBeUndefined();
    // Exact duplicate rows get a deterministic occurrence suffix.
    expect(report.paints[2]?.id).toBe(`${report.paints[0]?.id}#2`);
    // parseCatalog is the paints-only view of the same quarantine.
    expect(
      parseCatalog({ brand: 'A', rows: [['B', '1', 'C', 'bad']] }),
    ).toEqual([]);
    // A malformed top-level shape is still a hard error.
    expect(() => parseCatalog({ rows: [] })).toThrow();
    expect(() => parseCatalog(null)).toThrow();
  });

  it('marks hex confidence unknown without provenance', () => {
    const [paint] = parseCatalog({
      brand: 'Test',
      rows: [['Red', '1', 'Base', '#ff0000']],
    });
    expect(paint?.hexConfidence).toBe('unknown');
    expect(paint?.source).toBeUndefined();
  });
});

describe('real catalog identity', () => {
  const brands = JSON.parse(
    readFileSync('public/catalog/index.json', 'utf8'),
  ) as string[];
  const catalog = brands.flatMap(
    (brand) =>
      parseCatalogWithReport(
        JSON.parse(readFileSync(`public/catalog/${brand}.json`, 'utf8')),
      ).paints,
  );

  it('assigns a unique stable id to all 4,741 paints', () => {
    expect(catalog).toHaveLength(4741);
    expect(new Set(catalog.map((paint) => paintId(paint))).size).toBe(4741);
    expect(catalog.every((paint) => paint.source && paint.sourceBlob)).toBe(
      true,
    );
    expect(catalog.every((paint) => paint.hexConfidence === 'community')).toBe(
      true,
    );
  });

  it('migrates unique legacy keys and reports ambiguous ones', () => {
    const byLegacy = new Map<string, number>();
    for (const paint of catalog) {
      const key = legacyPaintKey(paint);
      byLegacy.set(key, (byLegacy.get(key) ?? 0) + 1);
    }
    const ambiguous = [...byLegacy.entries()].filter(([, n]) => n > 1);
    // The known real-catalog collisions (reused codes).
    expect(ambiguous).toHaveLength(6);
    const ambiguousKey = ambiguous[0]![0];
    const uniquePaint = catalog.find(
      (paint) =>
        paint !== catalog[0] && byLegacy.get(legacyPaintKey(paint)) === 1,
    )!;
    const resolution = resolveLegacyPaintIds(
      [
        legacyPaintKey(uniquePaint),
        ambiguousKey,
        paintId(catalog[0]!),
        '["Nope","Nowhere","X"]',
        legacyPaintKey(uniquePaint),
      ],
      catalog,
    );
    expect(resolution.ids).toEqual([
      paintId(uniquePaint),
      paintId(catalog[0]!),
    ]);
    expect(resolution.ambiguousLegacyKeys).toEqual([ambiguousKey]);
    expect(resolution.unknownIds).toEqual(['["Nope","Nowhere","X"]']);
  });
});
