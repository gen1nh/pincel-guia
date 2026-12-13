import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { computeMeshMetrics, type MeshMetrics } from '../domain/mesh/mesh-metrics';

export type MeshWorkerRequest = {
  id: number;
  buffer: ArrayBuffer;
};

export type MeshWorkerResponse =
  | { id: number; ok: true; metrics: MeshMetrics }
  | { id: number; ok: false };

/**
 * Streams binary STL triangles straight from DataView without allocating
 * intermediate position/normal buffers so large sculpts (up to 350 MB) stay light.
 */
function parseBinaryStlMetrics(buffer: ArrayBuffer): MeshMetrics | null {
  if (buffer.byteLength < 84) return null;
  const view = new DataView(buffer);
  const triCount = view.getUint32(80, true);
  if (triCount === 0 || 84 + triCount * 50 !== buffer.byteLength) return null;

  let signedVolumeMm3 = 0;
  let areaMm2 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  let offset = 84;
  for (let i = 0; i < triCount; i++) {
    offset += 12; // skip facet normal
    const x1 = view.getFloat32(offset, true);
    const y1 = view.getFloat32(offset + 4, true);
    const z1 = view.getFloat32(offset + 8, true);
    const x2 = view.getFloat32(offset + 12, true);
    const y2 = view.getFloat32(offset + 16, true);
    const z2 = view.getFloat32(offset + 20, true);
    const x3 = view.getFloat32(offset + 24, true);
    const y3 = view.getFloat32(offset + 28, true);
    const z3 = view.getFloat32(offset + 32, true);
    offset += 38; // 3 vertices (36B) + uint16 attribute (2B)

    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (z1 < minZ) minZ = z1;
    if (x1 > maxX) maxX = x1;
    if (y1 > maxY) maxY = y1;
    if (z1 > maxZ) maxZ = z1;

    if (x2 < minX) minX = x2;
    if (y2 < minY) minY = y2;
    if (z2 < minZ) minZ = z2;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
    if (z2 > maxZ) maxZ = z2;

    if (x3 < minX) minX = x3;
    if (y3 < minY) minY = y3;
    if (z3 < minZ) minZ = z3;
    if (x3 > maxX) maxX = x3;
    if (y3 > maxY) maxY = y3;
    if (z3 > maxZ) maxZ = z3;

    const cx = y2 * z3 - z2 * y3;
    const cy = z2 * x3 - x2 * z3;
    const cz = x2 * y3 - y2 * x3;
    signedVolumeMm3 += (x1 * cx + y1 * cy + z1 * cz) / 6;

    const abx = x2 - x1;
    const aby = y2 - y1;
    const abz = z2 - z1;
    const acx = x3 - x1;
    const acy = y3 - y1;
    const acz = z3 - z1;
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    areaMm2 += 0.5 * Math.hypot(nx, ny, nz);
  }

  return {
    triangleCount: triCount,
    volumeCm3: Math.max(0, Math.abs(signedVolumeMm3) / 1000),
    surfaceAreaCm2: Math.max(0, areaMm2 / 100),
    widthMm: Number.isFinite(minX) ? Math.max(0, maxX - minX) : 0,
    depthMm: Number.isFinite(minY) ? Math.max(0, maxY - minY) : 0,
    heightMm: Number.isFinite(minZ) ? Math.max(0, maxZ - minZ) : 0,
  };
}

self.addEventListener('message', (event: MessageEvent<MeshWorkerRequest>) => {
  const { id, buffer } = event.data;
  try {
    const fastBinary = parseBinaryStlMetrics(buffer);
    if (fastBinary) {
      self.postMessage({
        id,
        ok: true,
        metrics: fastBinary,
      } satisfies MeshWorkerResponse);
      return;
    }

    const geometry = new STLLoader().parse(buffer);
    const pos = geometry.getAttribute('position');
    if (!pos) {
      geometry.dispose();
      self.postMessage({ id, ok: false } satisfies MeshWorkerResponse);
      return;
    }
    const idx = geometry.getIndex();
    const base = computeMeshMetrics(pos.array as ArrayLike<number>, idx?.array);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const metrics: MeshMetrics = {
      triangleCount: base.triangleCount,
      volumeCm3: base.volumeCm3,
      surfaceAreaCm2: base.surfaceAreaCm2,
      widthMm: box ? Math.max(0, box.max.x - box.min.x) : base.widthMm,
      depthMm: box ? Math.max(0, box.max.y - box.min.y) : base.depthMm,
      heightMm: box ? Math.max(0, box.max.z - box.min.z) : base.heightMm,
    };
    geometry.dispose();
    self.postMessage({ id, ok: true, metrics } satisfies MeshWorkerResponse);
  } catch {
    self.postMessage({ id, ok: false } satisfies MeshWorkerResponse);
  }
});
