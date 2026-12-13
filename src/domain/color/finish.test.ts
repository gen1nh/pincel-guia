import { describe, expect, it } from 'vitest';
import { classifyPaintFinish, findCrossBrandEquivalents } from './finish';
import type { CatalogPaint } from './catalog';

const sampleCatalog: CatalogPaint[] = [
  { brand: 'Citadel', name: 'Mephiston Red', code: '21-03', range: 'Base', hex: '#9a1115' },
  { brand: 'Citadel', name: 'Agrax Earthshade', code: '24-15', range: 'Shade', hex: '#493122' },
  { brand: 'Citadel', name: 'Flesh Tearers Red', code: '29-14', range: 'Contrast', hex: '#881116' },
  { brand: 'Citadel', name: 'Leadbelcher', code: '21-28', range: 'Base', hex: '#6c7075' },
  { brand: 'Vallejo', name: 'Crimson', code: '70.926', range: 'Model Color', hex: '#98161c' },
  { brand: 'Vallejo', name: 'Gunmetal Grey', code: '70.863', range: 'Model Color', hex: '#555b61' },
  { brand: 'Vallejo', name: 'White Primer', code: '70.600', range: 'Surface Primer', hex: '#f1f0ec' },
  { brand: 'Vallejo', name: 'Chrome', code: '77.707', range: 'Metal Color', hex: '#c8cdd2' },
  { brand: 'Army Painter', name: 'Dragon Red', code: 'WP1104', range: 'Warpaints', hex: '#9a1719' },
  { brand: 'Army Painter', name: 'Dark Tone', code: 'WP1136', range: 'Warpaints Wash', hex: '#282522' },
  { brand: 'Army Painter', name: 'Blood Red', code: 'SP2006', range: 'Speedpaint Set 2.0', hex: '#961216' },
  { brand: 'Acrilex', name: 'Vermelho Fogo', code: '507', range: 'Acrilex Paints', hex: '#a91c1c' },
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
    const equivalents = findCrossBrandEquivalents(sampleCatalog[0]!, sampleCatalog);
    expect(equivalents.length).toBeGreaterThan(0);
    expect(equivalents.every((entry) => entry.paint.brand !== 'Citadel')).toBe(true);
    const armyPainter = equivalents.find((entry) => entry.paint.brand === 'Army Painter');
    expect(armyPainter?.paint.name).toBe('Dragon Red');
    expect(armyPainter?.sameFinish).toBe(true);
  });
});
