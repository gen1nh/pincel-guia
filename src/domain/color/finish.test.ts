import { describe, expect, it } from 'vitest';
import { classifyPaintFinish, findCrossBrandEquivalents } from './finish';
import type { CatalogPaint } from './catalog';

const sampleCatalog: CatalogPaint[] = [
  {
    brand: 'Citadel',
    name: 'Mephiston Red',
    code: '21-03',
    range: 'Base',
    hex: '#9a1115',
  },
  {
    brand: 'Citadel',
    name: 'Agrax Earthshade',
    code: '24-15',
    range: 'Shade',
    hex: '#493122',
  },
  {
    brand: 'Citadel',
    name: 'Flesh Tearers Red',
    code: '29-14',
    range: 'Contrast',
    hex: '#881116',
  },
  {
    brand: 'Citadel',
    name: 'Leadbelcher',
    code: '21-28',
    range: 'Base',
    hex: '#6c7075',
  },
  {
    brand: 'Vallejo',
    name: 'Crimson',
    code: '70.926',
    range: 'Model Color',
    hex: '#98161c',
  },
  {
    brand: 'Vallejo',
    name: 'Gunmetal Grey',
    code: '70.863',
    range: 'Model Color',
    hex: '#555b61',
  },
  {
    brand: 'Vallejo',
    name: 'White Primer',
    code: '70.600',
    range: 'Surface Primer',
    hex: '#f1f0ec',
  },
  {
    brand: 'Vallejo',
    name: 'Chrome',
    code: '77.707',
    range: 'Metal Color',
    hex: '#c8cdd2',
  },
  {
    brand: 'Army Painter',
    name: 'Dragon Red',
    code: 'WP1104',
    range: 'Warpaints',
    hex: '#9a1719',
  },
  {
    brand: 'Army Painter',
    name: 'Dark Tone',
    code: 'WP1136',
    range: 'Warpaints Wash',
    hex: '#282522',
  },
  {
    brand: 'Army Painter',
    name: 'Blood Red',
    code: 'SP2006',
    range: 'Speedpaint Set 2.0',
    hex: '#961216',
  },
  {
    brand: 'Acrilex',
    name: 'Vermelho Fogo',
    code: '507',
    range: 'Acrilex Paints',
    hex: '#a91c1c',
  },
];

describe('paint finish classification and cross-brand equivalents', () => {
  it('classifies standard, shade/wash, contrast/speedpaint, metallic and primer ranges accurately', () => {
    expect(classifyPaintFinish(sampleCatalog[0]!)).toBe('standard');
    expect(classifyPaintFinish(sampleCatalog[1]!)).toBe('wash');
    expect(classifyPaintFinish(sampleCatalog[2]!)).toBe('contrast');
    expect(classifyPaintFinish(sampleCatalog[3]!)).toBe('metallic');
    expect(classifyPaintFinish(sampleCatalog[6]!)).toBe('primer');
    expect(classifyPaintFinish(sampleCatalog[7]!)).toBe('metallic');
    expect(classifyPaintFinish(sampleCatalog[10]!)).toBe('contrast');
    expect(
      classifyPaintFinish({ name: 'Fulgurite Copper', range: 'Layer' }),
    ).toBe('metallic');
    expect(
      classifyPaintFinish({ name: 'Amarelo Ouro', range: 'Acrilex Paints' }),
    ).toBe('standard');
    expect(
      classifyPaintFinish({ name: 'Steel Legion Drab', range: 'Base' }),
    ).toBe('standard');
  });

  it('finds best cross-brand equivalents preferring same finish without including source brand', () => {
    const equivalents = findCrossBrandEquivalents(
      sampleCatalog[0]!,
      sampleCatalog,
    );
    expect(equivalents.length).toBeGreaterThan(0);
    expect(equivalents.every((entry) => entry.paint.brand !== 'Citadel')).toBe(
      true,
    );
    const armyPainter = equivalents.find(
      (entry) => entry.paint.brand === 'Army Painter',
    );
    expect(armyPainter?.paint.name).toBe('Dragon Red');
    expect(armyPainter?.sameFinish).toBe(true);
  });
});

import {
  classifyPaintPhysical,
  isMixablePaint,
  mixRiskForPaints,
} from './finish';

describe('physical classification', () => {
  const physical = (name: string, range: string) =>
    classifyPaintPhysical({ name, range });

  it('never treats non-pigment products as mixable ingredients', () => {
    const prohibited: Array<[string, string, string]> = [
      ['Cleaner', 'Premium Airbrush Color', 'technical'],
      ['Acrylic thinner', 'Acrylics Mini Gloss', 'technical'],
      ['Gloss Varnish', 'Arte Deco', 'technical'],
      ['Speedpaint Medium', 'Speedpaint Set 2.0', 'technical'],
      ['Retarder', 'Premium Airbrush Color', 'technical'],
      ['Texture Paint', 'Technical', 'technical'],
      ['Base White', 'Tamiya Spray', 'spray'],
      ['White Primer', 'Surface Primer', 'primer'],
      ['Dark Tone', 'Warpaints Wash', 'wash'],
      ['Flesh Tearers Red', 'Contrast', 'contrast'],
      ['Blood Red', 'Speedpaint Set 2.0', 'contrast'],
      ['Leadbelcher', 'Base', 'metallic'],
      ['Aluminum (Metallic)', 'Model Air', 'metallic'],
      ['Fluorescent Red', 'Game Color', 'fluorescent'],
      ['Neon Yellow', 'Warpaints Air', 'fluorescent'],
      ['Clear Red', 'Model Color', 'transparent'],
      ['Transparent Blue', 'Model Color', 'transparent'],
      ['Clear Base', 'Premium Airbrush Color', 'transparent'],
      ['Black Glaze', 'Model Color', 'transparent'],
    ];
    for (const [name, range, useKind] of prohibited) {
      const profile = physical(name, range);
      expect(profile.useKind, `${name} (${range})`).toBe(useKind);
      expect(profile.mixable, `${name} (${range})`).toBe('no');
      expect(isMixablePaint({ name, range })).toBe(false);
    }
  });

  it('allows ordinary paints and marks air/gloss as caution', () => {
    expect(physical('Mephiston Red', 'Base')).toMatchObject({
      useKind: 'standard',
      mixable: 'yes',
      opacity: 'opaque',
    });
    // "Medium" as a shade adjective stays an ordinary paint.
    expect(physical('Medium Blue', 'Model Color').mixable).toBe('yes');
    expect(physical('Amarelo Ouro', 'Acrilex Paints').mixable).toBe('yes');
    expect(physical('Red', 'Model Air')).toMatchObject({
      useKind: 'air',
      mixable: 'caution',
    });
    expect(physical('Black', 'Acrylics Mini Gloss')).toMatchObject({
      useKind: 'gloss',
      mixable: 'caution',
    });
  });

  it('reports opacity and trait flags honestly', () => {
    expect(physical('Agrax Earthshade', 'Shade').opacity).toBe(
      'semi-transparent',
    );
    expect(physical('Clear Red', 'Model Color')).toMatchObject({
      transparent: true,
      opacity: 'transparent',
    });
    expect(physical('Chrome', 'Metal Color')).toMatchObject({
      metallic: true,
      mixable: 'no',
    });
    expect(physical('Munitorum Varnish', 'Spray')).toMatchObject({
      technical: true,
      mixable: 'no',
    });
  });

  it('summarizes recipe physical risk', () => {
    expect(mixRiskForPaints([{ name: 'Red', range: 'Base' }])).toBe('low');
    expect(
      mixRiskForPaints([
        { name: 'Red', range: 'Base' },
        { name: 'Blue', range: 'Model Air' },
      ]),
    ).toBe('caution');
    expect(
      mixRiskForPaints([{ name: 'Cleaner', range: 'Premium Airbrush Color' }]),
    ).toBe('high');
    expect(mixRiskForPaints([])).toBe('unknown');
  });
});

describe('cross-brand equivalents ordering', () => {
  it('orders by the declared effective score, not raw distance', () => {
    const source: CatalogPaint = {
      brand: 'Citadel',
      name: 'Mephiston Red',
      code: '',
      range: 'Base',
      hex: '#9a1115',
    };
    const catalog: CatalogPaint[] = [
      source,
      // Same finish, a bit farther in raw distance.
      {
        brand: 'Vallejo',
        name: 'Crimson',
        code: '',
        range: 'Model Color',
        hex: '#a01820',
      },
      // Different finish, raw-closest: penalty must push it behind.
      {
        brand: 'Army Painter',
        name: 'Red Wash',
        code: '',
        range: 'Warpaints Wash',
        hex: '#9b1216',
      },
      {
        brand: 'Acrilex',
        name: 'Vermelho',
        code: '',
        range: 'Acrilex Paints',
        hex: '#b03030',
      },
    ];
    const equivalents = findCrossBrandEquivalents(source, catalog);
    const scores = equivalents.map((entry) => entry.effectiveScore);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    const wash = equivalents.find(
      (entry) => entry.paint.brand === 'Army Painter',
    )!;
    const vallejo = equivalents.find(
      (entry) => entry.paint.brand === 'Vallejo',
    )!;
    expect(wash.distance).toBeLessThan(vallejo.distance);
    expect(equivalents.indexOf(vallejo)).toBeLessThan(
      equivalents.indexOf(wash),
    );
    expect(wash.physical.useKind).toBe('wash');
    expect(wash.effectiveScore).toBeCloseTo(wash.distance + 2.5);
  });

  it('caps the number of equivalents', () => {
    const source: CatalogPaint = {
      brand: 'A',
      name: 'Red',
      code: '',
      range: 'Base',
      hex: '#ff0000',
    };
    const catalog: CatalogPaint[] = Array.from({ length: 30 }, (_, i) => ({
      brand: `Brand ${i}`,
      name: 'Red',
      code: '',
      range: 'Base',
      hex: '#fe0000',
    }));
    expect(findCrossBrandEquivalents(source, catalog, 100)).toHaveLength(20);
    expect(findCrossBrandEquivalents(source, catalog, 3)).toHaveLength(3);
    expect(findCrossBrandEquivalents(source, catalog, 0)).toHaveLength(0);
  });
});
