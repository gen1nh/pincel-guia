import { describe, expect, it } from 'vitest';
import { createMeshMetricsAccumulator } from '../../domain/mesh/mesh-metrics';
import { MESH_LIMITS } from '../../domain/site-config';
import {
  factorFromPercent,
  factorFromTargetHeight,
  meshFileSizeError,
  percentFromFactor,
  scaledDimensionMm,
  scaledVolumeCm3,
  targetHeightFromFactor,
} from './mesh-scale';

describe('mesh scale math', () => {
  it('converts percent to linear factor and back', () => {
    expect(factorFromPercent(100)).toBe(1);
    expect(factorFromPercent(50)).toBe(0.5);
    expect(factorFromPercent(200)).toBe(2);
    expect(percentFromFactor(1.5)).toBe(150);
    expect(factorFromPercent(0)).toBeUndefined();
    expect(factorFromPercent(Number.NaN)).toBeUndefined();
  });

  it('syncs target height with percent through the same factor', () => {
    const originalHeightMm = 80;
    const factor = factorFromTargetHeight(originalHeightMm, 120);
    expect(factor).toBe(1.5);
    expect(percentFromFactor(factor!)).toBe(150);
    expect(targetHeightFromFactor(originalHeightMm, factor!)).toBe(120);
    // Round trip: percent -> height -> percent is stable.
    const fromPercent = factorFromPercent(75)!;
    const height = targetHeightFromFactor(originalHeightMm, fromPercent);
    expect(height).toBe(60);
    expect(factorFromTargetHeight(originalHeightMm, height)).toBe(0.75);
    expect(factorFromTargetHeight(0, 10)).toBeUndefined();
    expect(factorFromTargetHeight(80, 0)).toBeUndefined();
  });

  it('scales volume with the cube of the linear factor', () => {
    expect(scaledVolumeCm3(10, 1)).toBe(10);
    expect(scaledVolumeCm3(10, 2)).toBe(80);
    expect(scaledVolumeCm3(10, 0.5)).toBe(1.25);
    expect(scaledVolumeCm3(10, 1.5)).toBeCloseTo(33.75);
    expect(scaledDimensionMm(40, 1.5)).toBe(60);
  });

  it('rejects files above the ceiling before reading', () => {
    const max = MESH_LIMITS.maxEstimatorBytes;
    expect(max).toBeGreaterThan(80 * 1024 * 1024);
    expect(meshFileSizeError(max, max)).toBeUndefined();
    expect(meshFileSizeError(max + 1, max)).toBe('too-large');
    expect(meshFileSizeError(Number.NaN, max)).toBe('too-large');
  });
});

/**
 * Synthetic binary STL above the old 80 MB ceiling, generated in
 * chunks (never a real model): repeated tetrahedra of known size.
 * Proves the chunked path reads, measures dimensions/volume and
 * scales without materializing anything beyond one buffer.
 */
describe('large synthetic STL above 80 MB', () => {
  it('reads in chunks, measures and scales', () => {
    const triangles = 1_800_000; // 84 + 50 * 1.8M ~= 90 MB
    const byteLength = 84 + triangles * 50;
    expect(byteLength).toBeGreaterThan(80 * 1024 * 1024);
    expect(
      meshFileSizeError(byteLength, MESH_LIMITS.maxEstimatorBytes),
    ).toBeUndefined();

    const buffer = new ArrayBuffer(byteLength);
    const view = new DataView(buffer);
    view.setUint32(80, triangles, true);
    // One face repeated, offset from origin so signed volume is
    // nonzero: vertices (10,10,10) (20,10,10) (10,20,30).
    for (let i = 0; i < triangles; i += 1) {
      const offset = 84 + i * 50 + 12; // skip normal
      view.setFloat32(offset, 10, true);
      view.setFloat32(offset + 4, 10, true);
      view.setFloat32(offset + 8, 10, true);
      view.setFloat32(offset + 12, 20, true);
      view.setFloat32(offset + 16, 10, true);
      view.setFloat32(offset + 20, 10, true);
      view.setFloat32(offset + 24, 10, true);
      view.setFloat32(offset + 28, 20, true);
      view.setFloat32(offset + 32, 30, true);
    }

    // Chunked consumption, like the estimator's streamed read.
    const accumulator = createMeshMetricsAccumulator();
    const chunkBytes = Math.floor((8 * 1024 * 1024) / 50) * 50;
    let progress = 0;
    for (let start = 84; start < byteLength; start += chunkBytes) {
      const end = Math.min(byteLength, start + chunkBytes);
      for (let offset = start; offset + 50 <= end; offset += 50) {
        const v = offset + 12;
        accumulator.addTriangle(
          view.getFloat32(v, true),
          view.getFloat32(v + 4, true),
          view.getFloat32(v + 8, true),
          view.getFloat32(v + 12, true),
          view.getFloat32(v + 16, true),
          view.getFloat32(v + 20, true),
          view.getFloat32(v + 24, true),
          view.getFloat32(v + 28, true),
          view.getFloat32(v + 32, true),
        );
      }
      progress = end / byteLength;
    }
    expect(progress).toBe(1);

    const metrics = accumulator.finish();
    expect(metrics.triangleCount).toBe(triangles);
    expect(metrics.widthMm).toBe(10);
    expect(metrics.depthMm).toBe(10);
    expect(metrics.heightMm).toBe(20);
    expect(metrics.volumeCm3).toBeGreaterThan(0);

    const factor = factorFromTargetHeight(metrics.heightMm, 50)!;
    expect(factor).toBe(2.5);
    expect(scaledDimensionMm(metrics.heightMm, factor)).toBe(50);
    expect(scaledVolumeCm3(metrics.volumeCm3, factor)).toBeCloseTo(
      metrics.volumeCm3 * 15.625,
    );
  }, 60_000);
});
