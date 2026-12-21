import { describe, expect, it } from 'vitest';
import {
  applyScaleSample,
  defaultMixPaints,
  defaultMixSnapshot,
  mixSnapshot,
  recipePaintPreservingIdentity,
  scaleFormulaPercentages,
  type MixPaint,
} from './mix-snapshot';

const paints: MixPaint[] = [
  { rowId: 1, name: 'Azul', brand: 'Marca', hex: '#2244aa', drops: 3 },
  { rowId: 2, name: 'Branco', brand: 'Marca', hex: '#ffffff', drops: 2 },
  { rowId: 3, name: 'Preto', brand: 'Marca', hex: '#111111', drops: 4 },
];

describe('mix snapshot baseline', () => {
  it('reset baseline equals the snapshot of the clean default mix', () => {
    const live = mixSnapshot(
      defaultMixPaints.map((paint) => ({ ...paint })),
      { application: 'color' },
      0,
      undefined,
    );
    expect(defaultMixSnapshot()).toBe(live);
  });

  it('differs from a restored draft snapshot', () => {
    const restored = mixSnapshot(
      [
        {
          rowId: 1,
          name: 'Azul',
          brand: 'Personalizada',
          hex: '#2244aa',
          drops: 3,
        },
      ],
      { application: 'brush' },
      2,
      undefined,
    );
    expect(defaultMixSnapshot()).not.toBe(restored);
  });
});

describe('scale sample application', () => {
  it('never writes 0 drops: an extreme removes that paint', () => {
    const applied = applyScaleSample(paints, 1, 2, [8, 0]);
    expect(applied.map((paint) => paint.rowId)).toEqual([1, 3]);
    expect(applied.every((paint) => paint.drops >= 1)).toBe(true);
    expect(applied[0]?.drops).toBe(8);
    expect(applied[1]?.drops).toBe(4);
    const otherExtreme = applyScaleSample(paints, 1, 2, [0, 8]);
    expect(otherExtreme.map((paint) => paint.rowId)).toEqual([2, 3]);
  });

  it('percentages cover the whole formula, not only the pair', () => {
    const percentages = scaleFormulaPercentages(paints, 1, 2, [6, 2]);
    expect(percentages.get(1)).toBeCloseTo(50);
    expect(percentages.get(2)).toBeCloseTo(16.67, 1);
    expect(percentages.get(3)).toBeCloseTo(33.33, 1);
    const sum = [...percentages.values()].reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(100);
  });

  it('extreme percentages exclude the removed paint', () => {
    const percentages = scaleFormulaPercentages(paints, 1, 2, [8, 0]);
    expect(percentages.has(2)).toBe(false);
    expect(percentages.get(1)).toBeCloseTo((8 / 12) * 100);
    expect(percentages.get(3)).toBeCloseTo((4 / 12) * 100);
  });
});

describe('paint identity preservation', () => {
  it('keeps id, code, range and tinting strength', () => {
    const preserved = recipePaintPreservingIdentity({
      id: 'vallejo-model-color-70.951',
      name: 'White',
      brand: 'Vallejo',
      code: '70.951',
      range: 'Model Color',
      hex: '#ffffff',
      drops: 2,
      tintingStrength: 1.4,
    } as never);
    expect(preserved).toMatchObject({
      id: 'vallejo-model-color-70.951',
      code: '70.951',
      range: 'Model Color',
      tintingStrength: 1.4,
    });
  });
});
