import { inspectGlbTriangles } from './glb-inspect';

/**
 * Triangle-ceiling preflight for the paths that do NOT go through the
 * mesh worker (revisão 17/12): when the worker is unavailable the viewer
 * used to hand the raw buffer straight to the main-thread parser, so the
 * emergency path was exactly the one that could freeze a phone with
 * millions of triangles. Counting here is allocation-free: binary STL
 * reads the header count, ASCII STL scans for `endfacet`, GLB/VRM reuses
 * the JSON-only inspect. A file that cannot be counted is rejected
 * instead of waved through.
 */

export function countStlTriangles(buffer: ArrayBuffer): number {
  if (buffer.byteLength >= 84) {
    const view = new DataView(buffer);
    const declared = view.getUint32(80, true);
    if (declared > 0 && 84 + declared * 50 === buffer.byteLength) {
      return declared;
    }
  }
  // ASCII STL: count `endfacet` records (case-insensitive byte scan, no
  // string allocation for a potentially 64 MB file).
  const bytes = new Uint8Array(buffer);
  const needle = 'endfacet';
  let count = 0;
  outer: for (let i = 0; i + needle.length <= bytes.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      const byte = bytes[i + j]!;
      const lower = byte >= 65 && byte <= 90 ? byte + 32 : byte;
      if (lower !== needle.charCodeAt(j)) continue outer;
    }
    count += 1;
    i += needle.length - 1;
  }
  if (count === 0) throw new Error('invalid-model');
  return count;
}

export function assertViewerMeshWithinCeiling(
  ext: 'stl' | 'glb' | 'vrm',
  buffer: ArrayBuffer,
  maxTriangles: number,
): number {
  const triangleCount =
    ext === 'stl'
      ? countStlTriangles(buffer)
      : inspectGlbTriangles(buffer).triangleCount;
  if (triangleCount > maxTriangles) {
    throw new Error('too-many-triangles');
  }
  return triangleCount;
}
