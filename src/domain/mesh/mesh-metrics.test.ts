import { describe, expect, it } from 'vitest';
import {
  computeMeshMetrics,
  createMeshMetricsAccumulator,
  estimatePrintMaterial,
  scaleMeshMetrics,
} from './mesh-metrics';
import {
  extractUnitFromModelXml,
  inspectThreeMfPackage,
} from './threemf-archive';

/** Builds an indexed 10mm × 10mm × 10mm cube (volume = 1000 mm³ = 1 cm³, area = 600 mm² = 6 cm²). */
function cubePositionsAndIndices() {
  const positions = new Float32Array([
    0,
    0,
    0, // 0
    10,
    0,
    0, // 1
    10,
    10,
    0, // 2
    0,
    10,
    0, // 3
    0,
    0,
    10, // 4
    10,
    0,
    10, // 5
    10,
    10,
    10, // 6
    0,
    10,
    10, // 7
  ]);
  const indices = new Uint16Array([
    0,
    2,
    1,
    0,
    3,
    2, // bottom (-Z)
    4,
    5,
    6,
    4,
    6,
    7, // top (+Z)
    0,
    1,
    5,
    0,
    5,
    4, // front (-Y)
    2,
    3,
    7,
    2,
    7,
    6, // back (+Y)
    0,
    4,
    7,
    0,
    7,
    3, // left (-X)
    1,
    2,
    6,
    1,
    6,
    5, // right (+X)
  ]);
  return { positions, indices };
}

/** Builds a minimal uncompressed ZIP archive containing a single entry with controlled central directory sizes. */
function makeMinimalZipWithEntry(
  name: string,
  payloadText: string,
  overrideUncompressedSize?: number,
): ArrayBuffer {
  const nameBytes = new TextEncoder().encode(name);
  const dataBytes = new TextEncoder().encode(payloadText);
  const localSize = 30 + nameBytes.length + dataBytes.length;
  const cdSize = 46 + nameBytes.length;
  const total = localSize + cdSize + 22;
  const buf = new ArrayBuffer(total);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // Local file header
  view.setUint32(0, 0x04034b50, true);
  view.setUint16(26, nameBytes.length, true);
  bytes.set(nameBytes, 30);
  bytes.set(dataBytes, 30 + nameBytes.length);

  // Central directory header
  const cd = localSize;
  view.setUint32(cd, 0x02014b50, true);
  view.setUint16(cd + 10, 0, true); // stored
  view.setUint32(cd + 20, dataBytes.length, true);
  view.setUint32(cd + 24, overrideUncompressedSize ?? dataBytes.length, true);
  view.setUint16(cd + 28, nameBytes.length, true);
  view.setUint32(cd + 42, 0, true);
  bytes.set(nameBytes, cd + 46);

  // End of central directory
  const eocd = cd + cdSize;
  view.setUint32(eocd, 0x06054b50, true);
  view.setUint16(eocd + 10, 1, true);
  view.setUint32(eocd + 12, cdSize, true);
  view.setUint32(eocd + 16, cd, true);

  return buf;
}

describe('computeMeshMetrics, 3MF archive inspection, and print estimates', () => {
  it('computes exact volume, surface area and dimensions for a 10mm cube and scales cm/in properly', () => {
    const { positions, indices } = cubePositionsAndIndices();
    const metrics = computeMeshMetrics(positions, indices);
    expect(metrics.triangleCount).toBe(12);
    expect(metrics.volumeCm3).toBeCloseTo(1, 5);
    expect(metrics.surfaceAreaCm2).toBeCloseTo(6, 5);
    expect(metrics.widthMm).toBeCloseTo(10, 5);

    const cmScaled = scaleMeshMetrics(metrics, 'cm');
    expect(cmScaled.widthMm).toBeCloseTo(100, 5);
    expect(cmScaled.volumeCm3).toBeCloseTo(1000, 3);
    expect(cmScaled.surfaceAreaCm2).toBeCloseTo(600, 3);
  });

  it('converts 3MF micron and foot units with the correct factor', () => {
    // micron/foot used to map to mm/in without a factor, so dimensions
    // came out 1000x / 12x off unless the user noticed and corrected.
    expect(extractUnitFromModelXml('<model unit="micron">')).toEqual({
      unit: 'micron',
      nonStandardUnit: 'micron',
    });
    expect(extractUnitFromModelXml('<model unit="foot">')).toEqual({
      unit: 'ft',
      nonStandardUnit: 'ft',
    });

    const { positions, indices } = cubePositionsAndIndices();
    const metrics = computeMeshMetrics(positions, indices);

    // Same cube expressed in microns: 10_000 micron side = 10 mm side.
    const micronCube = {
      ...metrics,
      widthMm: 10_000,
      depthMm: 10_000,
      heightMm: 10_000,
      volumeCm3: 1e9,
      surfaceAreaCm2: 6e6,
    };
    const fromMicron = scaleMeshMetrics(micronCube, 'micron');
    expect(fromMicron.widthMm).toBeCloseTo(10, 5);
    expect(fromMicron.volumeCm3).toBeCloseTo(1, 5);
    expect(fromMicron.surfaceAreaCm2).toBeCloseTo(6, 5);

    // 1 foot side = 304.8 mm side, volume (30.48 cm)^3.
    const footCube = {
      ...metrics,
      widthMm: 1,
      depthMm: 1,
      heightMm: 1,
      volumeCm3: 0.001,
      surfaceAreaCm2: 0.06,
    };
    const fromFoot = scaleMeshMetrics(footCube, 'ft');
    expect(fromFoot.widthMm).toBeCloseTo(304.8, 5);
    expect(fromFoot.volumeCm3).toBeCloseTo(30.48 ** 3, 3);
  });

  it('streaming accumulator (mesh worker path) matches computeMeshMetrics exactly', () => {
    const { positions, indices } = cubePositionsAndIndices();
    const accumulator = createMeshMetricsAccumulator();
    for (let i = 0; i < indices.length; i += 3) {
      const coords = [indices[i]!, indices[i + 1]!, indices[i + 2]!].flatMap(
        (vertex) => [
          positions[vertex * 3]!,
          positions[vertex * 3 + 1]!,
          positions[vertex * 3 + 2]!,
        ],
      ) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      accumulator.addTriangle(...coords);
    }
    expect(accumulator.finish()).toEqual(
      computeMeshMetrics(positions, indices),
    );
    expect(() =>
      createMeshMetricsAccumulator().addTriangle(
        0,
        0,
        0,
        Number.NaN,
        1,
        0,
        0,
        1,
        0,
      ),
    ).toThrow(/vértices inválidos/i);
  });

  it('rejects meshes containing NaN or Infinity coordinates instead of producing NaN', () => {
    const bad = new Float32Array([0, 0, 0, Number.NaN, 10, 0, 10, 10, 0]);
    expect(() => computeMeshMetrics(bad)).toThrow(/vértices inválidos/i);
  });

  it('detects 3MF XML units and rejects oversized expanded 3MF archives before inflating', async () => {
    expect(
      extractUnitFromModelXml('<model unit="centimeter" xml:lang="en-US">'),
    ).toEqual({
      unit: 'cm',
      nonStandardUnit: 'cm',
    });

    const cmZip = makeMinimalZipWithEntry(
      '3D/3dmodel.model',
      '<?xml version="1.0"?><model unit="centimeter"></model>',
    );
    const inspected = await inspectThreeMfPackage(cmZip);
    expect(inspected.detectedUnit).toBe('cm');

    const bombZip = makeMinimalZipWithEntry(
      '3D/3dmodel.model',
      '<model unit="millimeter"/>',
      500 * 1024 * 1024,
    );
    await expect(
      inspectThreeMfPackage(bombZip, 180 * 1024 * 1024),
    ).rejects.toThrow('3mf-expanded-too-large');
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
