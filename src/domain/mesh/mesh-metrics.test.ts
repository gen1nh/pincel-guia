import { describe, expect, it } from 'vitest';
import { computeMeshMetrics, estimatePrintMaterial } from './mesh-metrics';

/** Builds an indexed 10mm × 10mm × 10mm cube (volume = 1000 mm³ = 1 cm³, area = 600 mm² = 6 cm²). */
function cubePositionsAndIndices() {
  const positions = new Float32Array([
    0, 0, 0, // 0
    10, 0, 0, // 1
    10, 10, 0, // 2
    0, 10, 0, // 3
    0, 0, 10, // 4
    10, 0, 10, // 5
    10, 10, 10, // 6
    0, 10, 10, // 7
  ]);
  const indices = new Uint16Array([
    0, 2, 1, 0, 3, 2, // bottom (-Z)
    4, 5, 6, 4, 6, 7, // top (+Z)
    0, 1, 5, 0, 5, 4, // front (-Y)
    2, 3, 7, 2, 7, 6, // back (+Y)
    0, 4, 7, 0, 7, 3, // left (-X)
    1, 2, 6, 1, 6, 5, // right (+X)
  ]);
  return { positions, indices };
}

describe('computeMeshMetrics and print material estimates', () => {
  it('computes exact volume, surface area and dimensions for a 10mm cube', () => {
    const { positions, indices } = cubePositionsAndIndices();
    const metrics = computeMeshMetrics(positions, indices);
    expect(metrics.triangleCount).toBe(12);
    expect(metrics.volumeCm3).toBeCloseTo(1, 5);
    expect(metrics.surfaceAreaCm2).toBeCloseTo(6, 5);
    expect(metrics.widthMm).toBeCloseTo(10, 5);
    expect(metrics.depthMm).toBeCloseTo(10, 5);
    expect(metrics.heightMm).toBeCloseTo(10, 5);
  });

  it('estimates resin mL with support allowance and PLA filament grams with infill', () => {
    const metrics = {
      triangleCount: 1200,
      volumeCm3: 20,
      surfaceAreaCm2: 45,
      widthMm: 32,
      depthMm: 30,
      heightMm: 75,
    };

    const resin = estimatePrintMaterial(metrics, {
      technology: 'resin',
      hollowResin: false,
      wallThicknessMm: 2,
      infillPct: 100,
      supportsPct: 15,
    });
    expect(resin.unit).toBe('mL');
    expect(resin.amount).toBeCloseTo(23, 1);

    const pla = estimatePrintMaterial(metrics, {
      technology: 'pla',
      hollowResin: false,
      wallThicknessMm: 1.2,
      infillPct: 15,
      supportsPct: 10,
    });
    expect(pla.unit).toBe('g');
    expect(pla.amount).toBeGreaterThan(8);
    expect(pla.amount).toBeLessThan(28);
  });
});
