import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { unzipSync } from 'three/examples/jsm/libs/fflate.module.js';
import {
  computeMeshMetrics,
  createMeshMetricsAccumulator,
  isFiniteMeshMetrics,
  type MeshMetrics,
  type MeshUnit,
} from '../domain/mesh/mesh-metrics';
import { inspectThreeMfPackage } from '../domain/mesh/threemf-archive';
import { parseThreeMfModelMetrics } from '../domain/mesh/threemf-model';
import { inspectGlbTriangles } from '../domain/mesh/glb-inspect';
import {
  extractGlbGeometry,
  type WorkerMeshPart,
} from '../domain/mesh/glb-parse';
import { MESH_LIMITS } from '../domain/site-config';

export type { WorkerMeshPart };

/**
 * Dedicated mesh worker (Etapa 4): every heavy parse runs here, never on
 * the main thread — STL metrics, 3MF metrics (pure domain reader; the
 * ThreeMFLoader needs DOMParser, absent in workers), STL geometry for
 * the 3D viewer (parse + weld + normals, transferred back), and GLB/VRM
 * triangle preflight. The client enforces timeout/cancel by terminating
 * this worker, so a stuck parse cannot freeze the tab.
 */
export type MeshWorkerRequest =
  | { id: number; kind: 'stl-metrics'; buffer: ArrayBuffer }
  | { id: number; kind: '3mf-metrics'; buffer: ArrayBuffer }
  | {
      id: number;
      kind: 'stl-geometry';
      buffer: ArrayBuffer;
      maxTriangles: number;
    }
  | { id: number; kind: 'glb-inspect'; buffer: ArrayBuffer }
  | {
      id: number;
      kind: 'glb-geometry';
      buffer: ArrayBuffer;
      maxTriangles: number;
    };

export type MeshWorkerResponse =
  | {
      id: number;
      ok: true;
      kind: 'metrics';
      metrics: MeshMetrics;
      detectedUnit?: MeshUnit;
      nonStandardUnit?: string;
    }
  | {
      id: number;
      ok: true;
      kind: 'geometry';
      positions: ArrayBuffer;
      normals: ArrayBuffer;
      indices: ArrayBuffer | null;
      indexIsUint32: boolean;
      rawSize: [number, number, number];
      triangleCount: number;
    }
  | { id: number; ok: true; kind: 'glb'; triangleCount: number }
  | {
      id: number;
      ok: true;
      kind: 'glb-scene';
      meshes: WorkerMeshPart[];
      triangleCount: number;
    }
  | { id: number; ok: true; kind: 'glb-fallback'; triangleCount: number }
  | { id: number; ok: false; error?: string };

function post(response: MeshWorkerResponse, transfer: Transferable[] = []) {
  self.postMessage(response, { transfer });
}

function errorCode(caught: unknown): string {
  if (caught instanceof Error && caught.message) return caught.message;
  return 'parse-error';
}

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

function stlMetrics(id: number, buffer: ArrayBuffer) {
  const fastBinary = parseBinaryStlMetrics(buffer);
  if (fastBinary) {
    if ('invalid' in fastBinary) {
      post({ id, ok: false, error: 'invalid-geometry' });
      return;
    }
    post({ id, ok: true, kind: 'metrics', metrics: fastBinary.metrics });
    return;
  }

  const geometry = new STLLoader().parse(buffer);
  try {
    const pos = geometry.getAttribute('position');
    if (!pos) {
      post({ id, ok: false, error: 'empty' });
      return;
    }
    const idx = geometry.getIndex();
    const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
    if (triCount <= 0) {
      post({ id, ok: false, error: 'empty' });
      return;
    }
    if (triCount > MESH_LIMITS.maxTriangles) {
      post({ id, ok: false, error: 'too-many-triangles' });
      return;
    }
    const metrics = computeMeshMetrics(
      pos.array as ArrayLike<number>,
      idx?.array,
    );
    if (!isFiniteMeshMetrics(metrics)) {
      post({ id, ok: false, error: 'invalid-geometry' });
      return;
    }
    post({ id, ok: true, kind: 'metrics', metrics });
  } finally {
    geometry.dispose();
  }
}

async function threeMfMetrics(id: number, buffer: ArrayBuffer) {
  // Central-directory bomb check before inflating anything.
  await inspectThreeMfPackage(buffer, MESH_LIMITS.max3mfExpandedBytes);
  const files = unzipSync(new Uint8Array(buffer), {
    filter: (file) => file.name.toLowerCase().endsWith('.model'),
  });
  const result = parseThreeMfModelMetrics(files, MESH_LIMITS.maxTriangles);
  if (!isFiniteMeshMetrics(result.metrics)) {
    post({ id, ok: false, error: 'invalid-geometry' });
    return;
  }
  post({
    id,
    ok: true,
    kind: 'metrics',
    metrics: result.metrics,
    detectedUnit: result.detectedUnit,
    nonStandardUnit: result.nonStandardUnit,
  });
}

/** Viewer STL: parse, weld moderate meshes, center, normals — off-thread. */
function stlGeometry(id: number, buffer: ArrayBuffer, maxTriangles: number) {
  let geometry = new STLLoader().parse(buffer);
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    geometry.dispose();
    post({ id, ok: false, error: 'empty' });
    return;
  }
  const triangleCount = Math.floor(posAttr.count / 3);
  if (triangleCount > maxTriangles) {
    geometry.dispose();
    post({ id, ok: false, error: 'too-many-triangles' });
    return;
  }
  if (posAttr.count <= 450_000) {
    geometry.deleteAttribute('normal');
    const welded = mergeVertices(geometry, 1e-4);
    geometry.dispose();
    geometry = welded;
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const rawSize: [number, number, number] = box
    ? [box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z]
    : [0, 0, 0];
  geometry.center();
  geometry.computeVertexNormals();
  const positions = geometry.getAttribute('position');
  const normals = geometry.getAttribute('normal');
  const index = geometry.getIndex();
  const positionBuffer = (positions.array as Float32Array).slice()
    .buffer as ArrayBuffer;
  const normalBuffer = (normals.array as Float32Array).slice()
    .buffer as ArrayBuffer;
  const indexBuffer = index
    ? ((index.array as Uint16Array | Uint32Array).slice().buffer as ArrayBuffer)
    : null;
  const transfer: Transferable[] = [positionBuffer, normalBuffer];
  if (indexBuffer) transfer.push(indexBuffer);
  post(
    {
      id,
      ok: true,
      kind: 'geometry',
      positions: positionBuffer,
      normals: normalBuffer,
      indices: indexBuffer,
      indexIsUint32: index?.array instanceof Uint32Array,
      rawSize,
      triangleCount,
    },
    transfer,
  );
  geometry.dispose();
}

self.addEventListener('message', (event: MessageEvent<MeshWorkerRequest>) => {
  const request = event.data;
  const { id } = request;
  void (async () => {
    try {
      switch (request.kind) {
        case 'stl-metrics':
          stlMetrics(id, request.buffer);
          break;
        case '3mf-metrics':
          await threeMfMetrics(id, request.buffer);
          break;
        case 'stl-geometry':
          stlGeometry(id, request.buffer, request.maxTriangles);
          break;
        case 'glb-inspect': {
          const { triangleCount } = inspectGlbTriangles(request.buffer);
          post({ id, ok: true, kind: 'glb', triangleCount });
          break;
        }
        case 'glb-geometry': {
          try {
            const { meshes, triangleCount } = extractGlbGeometry(
              request.buffer,
              request.maxTriangles,
            );
            const transfer: Transferable[] = [];
            for (const part of meshes) {
              transfer.push(part.positions, part.normals);
              if (part.indices) transfer.push(part.indices);
            }
            post(
              { id, ok: true, kind: 'glb-scene', meshes, triangleCount },
              transfer,
            );
          } catch (caught) {
            if (caught instanceof Error && caught.message === 'requires-loader') {
              const { triangleCount } = inspectGlbTriangles(request.buffer);
              if (triangleCount > request.maxTriangles) {
                post({ id, ok: false, error: 'too-many-triangles' });
              } else {
                post({ id, ok: true, kind: 'glb-fallback', triangleCount });
              }
            } else {
              throw caught;
            }
          }
          break;
        }
      }
    } catch (caught) {
      post({ id, ok: false, error: errorCode(caught) });
    }
  })();
});
