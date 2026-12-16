import { describe, expect, it } from 'vitest';
import {
  buildTriangleBvh,
  intersectTriangleBvh,
  type BvhRay,
} from './triangle-bvh';

/** Deterministic pseudo-random generator for reproducible geometry. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

function randomSoup(triangleCount: number, seed = 42) {
  const rand = rng(seed);
  const positions = new Float32Array(triangleCount * 9);
  for (let i = 0; i < positions.length; i += 1) {
    positions[i] = rand() * 20 - 10;
  }
  return positions;
}

/** Brute-force Möller–Trumbore reference (the O(n) scan the BVH replaces). */
function bruteForce(
  positions: Float32Array,
  ray: BvhRay,
): { distance: number; faceIndex: number } | null {
  let best: { distance: number; faceIndex: number } | null = null;
  const triCount = positions.length / 9;
  for (let f = 0; f < triCount; f += 1) {
    const o = f * 9;
    const ax = positions[o]!;
    const ay = positions[o + 1]!;
    const az = positions[o + 2]!;
    const e1x = positions[o + 3]! - ax;
    const e1y = positions[o + 4]! - ay;
    const e1z = positions[o + 5]! - az;
    const e2x = positions[o + 6]! - ax;
    const e2y = positions[o + 7]! - ay;
    const e2z = positions[o + 8]! - az;
    const px = ray.direction[1] * e2z - ray.direction[2] * e2y;
    const py = ray.direction[2] * e2x - ray.direction[0] * e2z;
    const pz = ray.direction[0] * e2y - ray.direction[1] * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-12) continue;
    const inv = 1 / det;
    const tx = ray.origin[0] - ax;
    const ty = ray.origin[1] - ay;
    const tz = ray.origin[2] - az;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y;
    const qy = tz * e1x - tx * e1z;
    const qz = tx * e1y - ty * e1x;
    const v =
      (ray.direction[0] * qx + ray.direction[1] * qy + ray.direction[2] * qz) *
      inv;
    if (v < 0 || u + v > 1) continue;
    const distance = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (distance <= 0) continue;
    if (!best || distance < best.distance) best = { distance, faceIndex: f };
  }
  return best;
}

describe('triangle BVH', () => {
  it('acha o mesmo hit mais próximo que a varredura completa', () => {
    const positions = randomSoup(4000);
    const bvh = buildTriangleBvh(positions);
    const rand = rng(7);
    let hits = 0;
    for (let i = 0; i < 200; i += 1) {
      const ray: BvhRay = {
        origin: [rand() * 30 - 15, rand() * 30 - 15, 40],
        direction: [rand() * 0.4 - 0.2, rand() * 0.4 - 0.2, -1],
      };
      const expected = bruteForce(positions, ray);
      const actual = intersectTriangleBvh(bvh, ray);
      if (!expected) {
        expect(actual).toBeNull();
      } else {
        hits += 1;
        expect(actual).not.toBeNull();
        expect(actual!.distance).toBeCloseTo(expected.distance, 5);
        expect(actual!.point[2]).toBeCloseTo(
          ray.origin[2] + ray.direction[2] * expected.distance,
          4,
        );
      }
    }
    expect(hits).toBeGreaterThan(50);
  });

  it('suporta geometria indexada e devolve faceIndex/materialIndex', () => {
    // Two triangles sharing vertices; second belongs to material group 1.
    const positions = new Float32Array([
      -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
    ]);
    const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
    const bvh = buildTriangleBvh(positions, indices, [
      { start: 0, count: 3, materialIndex: 0 },
      { start: 3, count: 3, materialIndex: 1 },
    ]);
    const hit = intersectTriangleBvh(bvh, {
      origin: [-0.5, 0.5, 5],
      direction: [0, 0, -1],
    });
    expect(hit?.faceIndex).toBe(1);
    expect(hit?.materialIndex).toBe(1);
    expect(hit?.distance).toBeCloseTo(5, 6);
    expect(hit?.point).toEqual([-0.5, 0.5, 0]);
  });

  it('sem hit atrás do raio nem em malha vazia', () => {
    const positions = randomSoup(10);
    const bvh = buildTriangleBvh(positions);
    expect(
      intersectTriangleBvh(bvh, { origin: [0, 0, -40], direction: [0, 0, -1] }),
    ).toBeNull();
    const empty = buildTriangleBvh(new Float32Array(0));
    expect(
      intersectTriangleBvh(empty, { origin: [0, 0, 5], direction: [0, 0, -1] }),
    ).toBeNull();
  });
});
