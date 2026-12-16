import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import {
  computeMeshMetrics,
  createMeshMetricsAccumulator,
  isFiniteMeshMetrics,
  type MeshMetrics,
} from '../domain/mesh/mesh-metrics';
import { MESH_LIMITS } from '../domain/site-config';

export type MeshWorkerRequest = {
  id: number;
  buffer: ArrayBuffer;
};

export type MeshWorkerResponse =
  | { id: number; ok: true; metrics: MeshMetrics }
  | { id: number; ok: false; error?: string };

/**
 * Streams binary STL triangles straight from DataView into the domain
 * metrics accumulator, without allocating intermediate position/normal
 * buffers. The volume/area/bounding-box formula lives only in
 * `domain/mesh/mesh-metrics.ts`; this worker owns just the STL framing
 * and the triangle ceiling check before spending CPU.
 */
function parseBinaryStlMetrics(
  buffer: ArrayBuffer,
): { metrics: MeshMetrics } | { invalid: true } | null {
  if (buffer.byteLength < 84) return null;
  const view = new DataView(buffer);
  const triCount = view.getUint32(80, true);
  if (triCount === 0 || 84 + triCount * 50 !== buffer.byteLength) return null;
  if (triCount > MESH_LIMITS.maxTriangles) return { invalid: true };

  const accumulator = createMeshMetricsAccumulator();
  let offset = 84;
  try {
    for (let i = 0; i < triCount; i++) {
      offset += 12; // skip facet normal
      accumulator.addTriangle(
        view.getFloat32(offset, true),
        view.getFloat32(offset + 4, true),
        view.getFloat32(offset + 8, true),
        view.getFloat32(offset + 12, true),
        view.getFloat32(offset + 16, true),
        view.getFloat32(offset + 20, true),
        view.getFloat32(offset + 24, true),
        view.getFloat32(offset + 28, true),
        view.getFloat32(offset + 32, true),
      );
      offset += 38; // 3 vertices (36B) + uint16 attribute (2B)
    }
  } catch {
    return { invalid: true };
  }
  const metrics = accumulator.finish();
  return isFiniteMeshMetrics(metrics) ? { metrics } : { invalid: true };
}

self.addEventListener('message', (event: MessageEvent<MeshWorkerRequest>) => {
  const { id, buffer } = event.data;
  try {
    const fastBinary = parseBinaryStlMetrics(buffer);
    if (fastBinary) {
      if ('invalid' in fastBinary) {
        self.postMessage({
          id,
          ok: false,
          error: 'invalid-geometry',
        } satisfies MeshWorkerResponse);
        return;
      }
      self.postMessage({
        id,
        ok: true,
        metrics: fastBinary.metrics,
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
    const triCount = Math.floor(
      (idx ? idx.count : pos.count) / 3,
    );
    if (triCount <= 0 || triCount > MESH_LIMITS.maxTriangles) {
      geometry.dispose();
      self.postMessage({
        id,
        ok: false,
        error: 'too-many-triangles',
      } satisfies MeshWorkerResponse);
      return;
    }
    const metrics = computeMeshMetrics(
      pos.array as ArrayLike<number>,
      idx?.array,
    );
    geometry.dispose();
    if (!isFiniteMeshMetrics(metrics)) {
      self.postMessage({ id, ok: false } satisfies MeshWorkerResponse);
      return;
    }
    self.postMessage({ id, ok: true, metrics } satisfies MeshWorkerResponse);
  } catch {
    self.postMessage({ id, ok: false } satisfies MeshWorkerResponse);
  }
});
