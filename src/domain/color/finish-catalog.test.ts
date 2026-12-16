import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  classifyPaintFinish,
  paintFinishOrder,
  type PaintFinish,
} from './finish';

/**
 * The finish classifier is a name/range heuristic, so it is tested
 * against the real shipped catalog (4,741 paints), not samples:
 * unambiguous manufacturer ranges must classify uniformly, and the
 * known tricky names (varnish in a primer range, metallic airbrush
 * paints, plate mail, gloss range) are pinned individually.
 */
type CatalogFile = { brand: string; rows: [string, string, string, string][] };

const brands = JSON.parse(
  readFileSync('public/catalog/index.json', 'utf8'),
) as string[];
const catalog = brands.flatMap((brand) => {
  const file = JSON.parse(
    readFileSync(`public/catalog/${brand}.json`, 'utf8'),
  ) as CatalogFile;
  return file.rows.map(([name, code, range, hex]) => ({
    brand: file.brand,
    name,
    code,
    range,
    hex,
  }));
});

const byRange = (range: string) =>
  catalog.filter((paint) => paint.range === range);
const finishesOf = (range: string) =>
  new Set(byRange(range).map((paint) => classifyPaintFinish(paint)));
const find = (brand: string, name: string, range: string) =>
  catalog.find(
    (paint) =>
      paint.brand === brand && paint.name === name && paint.range === range,
  );

describe('finish classifier against the real catalog', () => {
  it('classifies all 4,741 catalog paints into a known finish', () => {
    expect(catalog).toHaveLength(4741);
    for (const paint of catalog) {
      expect(paintFinishOrder).toContain(classifyPaintFinish(paint));
    }
    const counts = Object.fromEntries(
      paintFinishOrder.map((finish) => [
        finish,
        catalog.filter((paint) => classifyPaintFinish(paint) === finish)
          .length,
      ]),
    ) as Record<PaintFinish, number>;
    // Regression snapshot: a deliberate classifier change updates these
    // numbers in the same commit, with the reason.
    expect(counts).toEqual({
      standard: 2835,
      metallic: 240,
      wash: 158,
      contrast: 254,
      air: 830,
      primer: 104,
      technical: 152,
      spray: 144,
      gloss: 24,
    });
  });

  it('unambiguous ranges classify uniformly', () => {
    // Technical/drybrush/weathering lines are not matte base paints.
    for (const range of [
      'Technical',
      'Dry',
      'Weathering FX',
      'Soil Works',
      'Game Color Special FX',
      'Auxiliary (3rd Gen)',
    ]) {
      expect(finishesOf(range), range).toEqual(new Set(['technical']));
    }
    // Contrast-family lines.
    for (const range of [
      'Contrast',
      'Speedpaint Set',
      'Speedpaint Set 2.0',
      'Xpress Color',
      'Xpress Color Intense',
      'Instant Colors Range',
    ]) {
      // Product-type names (Speedpaint Medium) are technical.
      const finishes = finishesOf(range);
      expect(
        [...finishes].every(
          (finish) => finish === 'contrast' || finish === 'technical',
        ),
        range,
      ).toBe(true);
      expect(finishes.has('contrast'), range).toBe(true);
    }
    // Metallic lines (varnish/medium names inside them are technical).
    for (const range of [
      'Metal Color',
      'Metallic (3rd Gen)',
      'Metal N Alchemy Range',
      'Liquid Gold',
      'Metallic Colours Paint Set',
    ]) {
      const finishes = finishesOf(range);
      expect([...finishes].sort(), range).toEqual(
        range === 'Metal Color' ? ['metallic', 'technical'] : ['metallic'],
      );
    }
  });

  it('airbrush ranges include their metallic paints (Air filter is complete)', () => {
    for (const range of [
      'Model Air',
      'Game Air',
      'Warpaints Air',
      'Air',
      'Air (3rd Gen)',
      'Premium Airbrush Color',
    ]) {
      const finishes = finishesOf(range);
      // Only product-type names leave the Air group: varnish/medium
      // (technical) and the one primer paint in AK's Air line.
      expect(
        [...finishes].every(
          (finish) =>
            finish === 'air' || finish === 'technical' || finish === 'primer',
        ),
        range,
      ).toBe(true);
      expect(finishes.has('air'), range).toBe(true);
    }
    const metallicAir = find('Vallejo', 'Aluminum (Metallic)', 'Model Air');
    expect(classifyPaintFinish(metallicAir!)).toBe('air');
  });

  it('spray ranges are spray, except varnish by name', () => {
    for (const range of ['Tamiya Spray', 'Aircraft Spray', 'Spray']) {
      const finishes = finishesOf(range);
      expect(
        [...finishes].every(
          (finish) => finish === 'spray' || finish === 'technical',
        ),
        range,
      ).toBe(true);
    }
    expect(
      classifyPaintFinish(find('Citadel', 'Munitorum Varnish', 'Spray')!),
    ).toBe('technical');
    expect(
      classifyPaintFinish(find('Citadel', 'Leadbelcher', 'Spray')!),
    ).toBe('spray');
  });

  it('varnish/medium/texture names are technical in any range', () => {
    for (const paint of catalog) {
      if (
        /\b(varnish|verniz|texture|thinner)\b/i.test(paint.name) ||
        /\bmedium\s*$/i.test(paint.name)
      ) {
        expect(
          classifyPaintFinish(paint),
          `${paint.brand} ${paint.name} (${paint.range})`,
        ).toBe('technical');
      }
    }
    // Varnishes catalogued under primer/wash ranges used to show as such.
    expect(
      classifyPaintFinish(
        find('Army Painter', 'Anti-Shine Matt Varnish', 'Warpaints Primer')!,
      ),
    ).toBe('technical');
    expect(
      classifyPaintFinish(find('Vallejo', 'Gloss Varnish', 'Arte Deco')!),
    ).toBe('technical');
  });

  it('gloss range is gloss unless the paint itself is metallic', () => {
    const finishes = finishesOf('Acrylics Mini Gloss');
    expect([...finishes].sort()).toEqual(['gloss', 'metallic', 'technical']);
    expect(
      classifyPaintFinish(find('Tamiya', 'Black', 'Acrylics Mini Gloss')!),
    ).toBe('gloss');
    expect(
      classifyPaintFinish(
        find('Tamiya', 'Metallic blue', 'Acrylics Mini Gloss')!,
      ),
    ).toBe('metallic');
  });

  it('known tricky names', () => {
    const cases: [string, string, string, PaintFinish][] = [
      // Plate mail used to fall through to standard.
      ['Army Painter', 'Plate Mail Metal', 'Warpaints', 'metallic'],
      ['Army Painter', 'Cobalt Metal', 'Warpaints Fanatic', 'metallic'],
      // Primer by name inside a wash range.
      ['Army Painter', 'Brush-On Primer', 'Warpaints Fanatic Wash', 'primer'],
      // Wash by name inside a standard range.
      ['Vallejo', 'Black Wash', 'Mecha Color', 'wash'],
      // Metallic primer stays primer (range decides application).
      ['Vallejo', 'Plate Mail Metal', 'Surface Primer', 'primer'],
      // Non-metallic compounds keep standard.
      ['Citadel', 'Steel Legion Drab', 'Base', 'standard'],
      ['Citadel', 'Golden Griffon', 'Dry', 'technical'],
      // "Medium" as a shade adjective is not a medium product.
      ['AK Interactive', 'Medium Green 42', 'Air (3rd Gen)', 'air'],
      ['Vallejo', 'Medium Blue', 'Model Color', 'standard'],
    ];
    for (const [brand, name, range, finish] of cases) {
      const paint = find(brand, name, range);
      expect(paint, `${brand} ${name} (${range})`).toBeDefined();
      expect(classifyPaintFinish(paint!), `${brand} ${name}`).toBe(finish);
    }
  });
});
