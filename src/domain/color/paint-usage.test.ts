import { describe, expect, it } from 'vitest';
import {
  areaFromHeightCm,
  defaultPieceSize,
  estimatePaintUsage,
  isPieceSize,
  piecePresets,
  type PieceSize,
} from './paint-usage';

const piece = (patch: Partial<PieceSize> = {}): PieceSize => ({
  areaCm2: 20,
  coats: 2,
  coverageCm2PerDrop: 6,
  wastePercent: 20,
  ...patch,
});

describe('estimatePaintUsage', () => {
  it('estimates a 32 mm miniature in a few drops, split by proportion', () => {
    // 20 cm² × 2 coats ÷ 6 cm²/drop × 1.2 waste = 8 drops of mix.
    const estimate = estimatePaintUsage(
      piece(),
      [{ drops: 2 }, { drops: 5 }],
      0,
    );
    expect(estimate.totalExact).toBeCloseTo(8);
    expect(estimate.paints[0]).toEqual({
      exact: expect.closeTo(16 / 7),
      rounded: 3,
    });
    expect(estimate.paints[1]).toEqual({
      exact: expect.closeTo(40 / 7),
      rounded: 6,
    });
    expect(estimate.thinner).toEqual({ exact: 0, rounded: 0 });
    expect(estimate.paintRounded).toBe(9);
    expect(estimate.totalRounded).toBe(9);
  });

  it('gives the diluent its share of the ready mix', () => {
    // 200 cm² × 2 ÷ 5 × 1.25 = 100 drops; recipe 3 paint : 1 thinner.
    const estimate = estimatePaintUsage(
      piece({ areaCm2: 200, coverageCm2PerDrop: 5, wastePercent: 25 }),
      [{ drops: 3 }],
      1,
    );
    expect(estimate.totalExact).toBeCloseTo(100);
    expect(estimate.paints[0]).toEqual({ exact: 75, rounded: 75 });
    expect(estimate.thinner).toEqual({ exact: 25, rounded: 25 });
    expect(estimate.totalRounded).toBe(100);
  });

  it('scales with coats, area and the editable coverage basis', () => {
    const base = estimatePaintUsage(piece(), [{ drops: 1 }], 0);
    const moreCoats = estimatePaintUsage(
      piece({ coats: 4 }),
      [{ drops: 1 }],
      0,
    );
    const biggerPiece = estimatePaintUsage(
      piece({ areaCm2: 200 }),
      [{ drops: 1 }],
      0,
    );
    const thinnerCoverage = estimatePaintUsage(
      piece({ coverageCm2PerDrop: 3 }),
      [{ drops: 1 }],
      0,
    );
    expect(moreCoats.totalExact).toBeCloseTo(base.totalExact * 2);
    expect(biggerPiece.totalExact).toBeCloseTo(base.totalExact * 10);
    expect(thinnerCoverage.totalExact).toBeCloseTo(base.totalExact * 2);
  });

  it('keeps at least one drop of each paint for a tiny piece', () => {
    const estimate = estimatePaintUsage(
      piece({ areaCm2: 2, coats: 1, wastePercent: 0 }),
      [{ drops: 9 }, { drops: 1 }],
      0,
    );
    expect(estimate.paints.map((paint) => paint.rounded)).toEqual([1, 1]);
    expect(estimate.totalRounded).toBe(2);
  });

  it('rejects invalid pieces and recipes instead of guessing', () => {
    expect(() =>
      estimatePaintUsage(piece({ areaCm2: 0 }), [{ drops: 1 }], 0),
    ).toThrow(RangeError);
    expect(() =>
      estimatePaintUsage(piece({ coats: 0 }), [{ drops: 1 }], 0),
    ).toThrow(RangeError);
    expect(() =>
      estimatePaintUsage(piece({ coverageCm2PerDrop: 0 }), [{ drops: 1 }], 0),
    ).toThrow(RangeError);
    expect(() => estimatePaintUsage(piece(), [], 0)).toThrow(RangeError);
    expect(() => estimatePaintUsage(piece(), [{ drops: 0 }], 0)).toThrow(
      RangeError,
    );
    expect(() => estimatePaintUsage(piece(), [{ drops: 1 }], -1)).toThrow(
      RangeError,
    );
  });
});

describe('piece presets and validation', () => {
  it('presets grow with height and follow the area rule', () => {
    for (const preset of piecePresets) {
      expect(
        isPieceSize({ ...defaultPieceSize, ...preset, presetId: preset.id }),
      ).toBe(true);
      expect(
        Math.abs(preset.areaCm2 - areaFromHeightCm(preset.heightCm)),
      ).toBeLessThanOrEqual(preset.areaCm2 * 0.05);
    }
    const areas = piecePresets.map((preset) => preset.areaCm2);
    expect(areas).toEqual([...areas].sort((a, b) => a - b));
  });

  it('areaFromHeightCm is quadratic and safe on bad input', () => {
    expect(areaFromHeightCm(3.2)).toBe(20);
    expect(areaFromHeightCm(10)).toBe(200);
    expect(areaFromHeightCm(0)).toBe(0);
    expect(areaFromHeightCm(Number.NaN)).toBe(0);
  });

  it('isPieceSize rejects out-of-range saved data', () => {
    expect(isPieceSize(defaultPieceSize)).toBe(true);
    expect(isPieceSize(undefined)).toBe(false);
    expect(isPieceSize({ ...defaultPieceSize, areaCm2: -1 })).toBe(false);
    expect(isPieceSize({ ...defaultPieceSize, coats: 1.5 })).toBe(false);
    expect(isPieceSize({ ...defaultPieceSize, presetId: 'castelo' })).toBe(
      false,
    );
    expect(isPieceSize({ ...defaultPieceSize, wastePercent: 500 })).toBe(false);
  });
});
