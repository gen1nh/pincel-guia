import { inspectGlbTriangles } from './glb-inspect';

export type WorkerMeshPart = {
  name: string;
  materialName: string;
  color: [number, number, number];
  positions: ArrayBuffer;
  normals: ArrayBuffer;
  indices: ArrayBuffer | null;
  indexIsUint32: boolean;
};

export type ExtractedGlbScene = {
  meshes: WorkerMeshPart[];
  triangleCount: number;
};

type GlbAccessor = {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
};

type GlbBufferView = {
  buffer: number;
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
};

type GlbMaterial = {
  name?: string;
  pbrMetallicRoughness?: { baseColorFactor?: number[] };
};

type GlbNode = {
  name?: string;
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
};

type GlbJson = {
  extensionsUsed?: string[];
  skins?: unknown[];
  images?: unknown[];
  buffers?: Array<{ uri?: string; byteLength?: number }>;
  bufferViews?: GlbBufferView[];
  accessors?: GlbAccessor[];
  materials?: GlbMaterial[];
  meshes?: Array<{
    name?: string;
    primitives?: Array<{
      mode?: number;
      indices?: number;
      material?: number;
      attributes?: Record<string, number>;
    }>;
  }>;
  nodes?: GlbNode[];
  scenes?: Array<{ nodes?: number[] }>;
  scene?: number;
};

const TYPE_COMPONENTS: Record<string, number> = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
};

/**
 * Hard ceilings for untrusted GLB structure (revisão 17/12). The triangle
 * ceiling alone does not bound allocation: a primitive with 3 indices can
 * declare 100M POSITION vertices. Extracted vertices are therefore capped
 * at 3 per allowed triangle (the non-indexed worst case), every accessor
 * byte range is validated against the BIN chunk *before* allocating, node
 * cycles are rejected, and total node visits are capped so a shared-child
 * DAG cannot expand exponentially.
 */
export const MAX_GLB_NODE_VISITS = 100_000;
export const MAX_GLB_NODE_DEPTH = 512;

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * Validates that `accessor` (count × elementBytes, honoring byteStride)
 * fits inside its bufferView and the BIN chunk. Returns the absolute start
 * offset and stride. Throws 'invalid-glb' before any allocation happens.
 */
function accessorRange(
  bin: DataView,
  views: GlbBufferView[],
  accessor: GlbAccessor,
  elementBytes: number,
): { start: number; stride: number } {
  const bv = views[accessor.bufferView ?? -1];
  if (!bv || bv.buffer !== 0) throw new Error('requires-loader');
  if (
    !isNonNegativeInteger(accessor.count) ||
    !isNonNegativeInteger(bv.byteLength) ||
    (bv.byteOffset !== undefined && !isNonNegativeInteger(bv.byteOffset)) ||
    (accessor.byteOffset !== undefined &&
      !isNonNegativeInteger(accessor.byteOffset)) ||
    (bv.byteStride !== undefined &&
      (!isNonNegativeInteger(bv.byteStride) || bv.byteStride === 0))
  ) {
    throw new Error('invalid-glb');
  }
  const stride =
    bv.byteStride && bv.byteStride >= elementBytes
      ? bv.byteStride
      : elementBytes;
  const viewStart = bv.byteOffset ?? 0;
  const start = viewStart + (accessor.byteOffset ?? 0);
  const viewEnd = viewStart + bv.byteLength;
  if (viewEnd > bin.byteLength || start > viewEnd) {
    throw new Error('invalid-glb');
  }
  if (accessor.count > 0) {
    const lastByte =
      start + (accessor.count - 1) * stride + elementBytes;
    if (!Number.isSafeInteger(lastByte) || lastByte > viewEnd) {
      throw new Error('invalid-glb');
    }
  }
  return { start, stride };
}

function multiplyMat4(a: Float64Array, b: Float64Array): Float64Array {
  const out = new Float64Array(16);
  for (let col = 0; col < 4; col += 1) {
    const b0 = b[col * 4]!;
    const b1 = b[col * 4 + 1]!;
    const b2 = b[col * 4 + 2]!;
    const b3 = b[col * 4 + 3]!;
    out[col * 4] = a[0]! * b0 + a[4]! * b1 + a[8]! * b2 + a[12]! * b3;
    out[col * 4 + 1] = a[1]! * b0 + a[5]! * b1 + a[9]! * b2 + a[13]! * b3;
    out[col * 4 + 2] = a[2]! * b0 + a[6]! * b1 + a[10]! * b2 + a[14]! * b3;
    out[col * 4 + 3] = a[3]! * b0 + a[7]! * b1 + a[11]! * b2 + a[15]! * b3;
  }
  return out;
}

function nodeLocalMatrix(node: GlbNode): Float64Array {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) {
    return Float64Array.from(node.matrix);
  }
  const [tx, ty, tz] = node.translation ?? [0, 0, 0];
  const [qx, qy, qz, qw] = node.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale ?? [1, 1, 1];

  const x2 = qx! + qx!;
  const y2 = qy! + qy!;
  const z2 = qz! + qz!;
  const xx = qx! * x2;
  const xy = qx! * y2;
  const xz = qx! * z2;
  const yy = qy! * y2;
  const yz = qy! * z2;
  const zz = qz! * z2;
  const wx = qw! * x2;
  const wy = qw! * y2;
  const wz = qw! * z2;

  return Float64Array.from([
    (1 - (yy + zz)) * sx!,
    (xy + wz) * sx!,
    (xz - wy) * sx!,
    0,
    (xy - wz) * sy!,
    (1 - (xx + zz)) * sy!,
    (yz + wx) * sy!,
    0,
    (xz + wy) * sz!,
    (yz - wx) * sz!,
    (1 - (xx + yy)) * sz!,
    0,
    tx!,
    ty!,
    tz!,
    1,
  ]);
}

function normalMatrix3(m: Float64Array): Float64Array {
  const a00 = m[0]!, a01 = m[1]!, a02 = m[2]!;
  const a10 = m[4]!, a11 = m[5]!, a12 = m[6]!;
  const a20 = m[8]!, a21 = m[9]!, a22 = m[10]!;
  const b01 = a22 * a11 - a12 * a21;
  const b11 = -a22 * a10 + a12 * a20;
  const b21 = a21 * a10 - a11 * a20;
  const det = a00 * b01 + a01 * b11 + a02 * b21;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) {
    return Float64Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  }
  const inv = 1 / det;
  // Transpose of cofactor = inverse-transpose stored column-major
  return Float64Array.from([
    b01 * inv,
    (-a22 * a01 + a02 * a21) * inv,
    (a12 * a01 - a02 * a11) * inv,
    b11 * inv,
    (a22 * a00 - a02 * a20) * inv,
    (-a12 * a00 + a02 * a10) * inv,
    b21 * inv,
    (-a21 * a00 + a01 * a20) * inv,
    (a11 * a00 - a01 * a10) * inv,
  ]);
}

function readBinChunk(buffer: ArrayBuffer, jsonLength: number): DataView {
  const offset = 20 + jsonLength;
  if (offset + 8 > buffer.byteLength) throw new Error('requires-loader');
  const view = new DataView(buffer);
  const binLen = view.getUint32(offset, true);
  const binType = view.getUint32(offset + 4, true);
  if (binType !== 0x004e4942 || offset + 8 + binLen > buffer.byteLength) {
    throw new Error('requires-loader');
  }
  return new DataView(buffer, offset + 8, binLen);
}

function readFloatVec3(
  bin: DataView,
  views: GlbBufferView[],
  accessor: GlbAccessor,
  maxCount: number,
): Float32Array {
  if (accessor.type !== 'VEC3' || accessor.componentType !== 5126) {
    throw new Error('requires-loader');
  }
  if (!isNonNegativeInteger(accessor.count)) {
    throw new Error('invalid-glb');
  }
  if (accessor.count > maxCount) throw new Error('too-many-vertices');
  const { start, stride } = accessorRange(bin, views, accessor, 12);
  const out = new Float32Array(accessor.count * 3);
  for (let i = 0; i < accessor.count; i += 1) {
    const base = start + i * stride;
    out[i * 3] = bin.getFloat32(base, true);
    out[i * 3 + 1] = bin.getFloat32(base + 4, true);
    out[i * 3 + 2] = bin.getFloat32(base + 8, true);
  }
  return out;
}

function readIndices(
  bin: DataView,
  views: GlbBufferView[],
  accessor: GlbAccessor,
): { array: Uint16Array | Uint32Array; isUint32: boolean } {
  if (accessor.type !== 'SCALAR' || (TYPE_COMPONENTS[accessor.type] ?? 0) !== 1) {
    throw new Error('requires-loader');
  }
  if (!isNonNegativeInteger(accessor.count)) {
    throw new Error('invalid-glb');
  }
  if (accessor.componentType === 5125) {
    const { start, stride } = accessorRange(bin, views, accessor, 4);
    const out = new Uint32Array(accessor.count);
    for (let i = 0; i < accessor.count; i += 1) {
      out[i] = bin.getUint32(start + i * stride, true);
    }
    return { array: out, isUint32: true };
  }
  if (accessor.componentType === 5123) {
    const { start, stride } = accessorRange(bin, views, accessor, 2);
    const out = new Uint16Array(accessor.count);
    for (let i = 0; i < accessor.count; i += 1) {
      out[i] = bin.getUint16(start + i * stride, true);
    }
    return { array: out, isUint32: false };
  }
  if (accessor.componentType === 5121) {
    const { start, stride } = accessorRange(bin, views, accessor, 1);
    const out = new Uint16Array(accessor.count);
    for (let i = 0; i < accessor.count; i += 1) {
      out[i] = bin.getUint8(start + i * stride);
    }
    return { array: out, isUint32: false };
  }
  throw new Error('requires-loader');
}

function computeFlatNormals(
  positions: Float32Array,
  indices?: Uint16Array | Uint32Array,
): Float32Array {
  const normals = new Float32Array(positions.length);
  const triVerts = indices ? indices.length : positions.length / 3;
  for (let i = 0; i + 2 < triVerts; i += 3) {
    const i0 = (indices ? indices[i]! : i) * 3;
    const i1 = (indices ? indices[i + 1]! : i + 1) * 3;
    const i2 = (indices ? indices[i + 2]! : i + 2) * 3;
    const ax = positions[i1]! - positions[i0]!;
    const ay = positions[i1 + 1]! - positions[i0 + 1]!;
    const az = positions[i1 + 2]! - positions[i0 + 2]!;
    const bx = positions[i2]! - positions[i0]!;
    const by = positions[i2 + 1]! - positions[i0 + 1]!;
    const bz = positions[i2 + 2]! - positions[i0 + 2]!;
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    for (const idx of [i0, i1, i2]) {
      normals[idx]! += nx;
      normals[idx + 1]! += ny;
      normals[idx + 2]! += nz;
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i]!;
    const y = normals[i + 1]!;
    const z = normals[i + 2]!;
    const len = Math.hypot(x, y, z) || 1;
    normals[i] = x / len;
    normals[i + 1] = y / len;
    normals[i + 2] = z / len;
  }
  return normals;
}

/**
 * Extracts static GLB 2.0 scene geometry in pure TypeScript so the Worker can
 * parse meshes off the main thread while honoring node transforms and
 * enforcing `maxTriangles` before buffer allocation. Falls back to
 * `'requires-loader'` for skinned/VRM, Draco-compressed, or textured GLBs.
 */
export function extractGlbGeometry(
  buffer: ArrayBuffer,
  maxTriangles: number,
): ExtractedGlbScene {
  const { triangleCount } = inspectGlbTriangles(buffer);
  if (triangleCount > maxTriangles) {
    throw new Error('too-many-triangles');
  }

  const view = new DataView(buffer);
  const jsonLength = view.getUint32(12, true);
  const json = JSON.parse(
    new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)),
  ) as GlbJson;

  if (
    json.extensionsUsed?.some((ext) => ext.includes('draco')) ||
    (json.skins && json.skins.length > 0) ||
    (json.images && json.images.length > 0) ||
    json.buffers?.some((buf) => typeof buf.uri === 'string')
  ) {
    throw new Error('requires-loader');
  }

  const bin = readBinChunk(buffer, jsonLength);
  const bufferViews = json.bufferViews ?? [];
  const accessors = json.accessors ?? [];
  const materials = json.materials ?? [];
  const meshes = json.meshes ?? [];
  const nodes = json.nodes ?? [];

  const extracted: WorkerMeshPart[] = [];
  // Total extracted vertices across every primitive/instance: 3 per
  // allowed triangle is the non-indexed worst case, so a legitimate mesh
  // inside the triangle ceiling always fits.
  const maxVertices = Math.max(0, Math.floor(maxTriangles)) * 3;
  let extractedVertices = 0;
  let nodeVisits = 0;
  const visitNode = (
    nodeIdx: number,
    parentWorld: Float64Array,
    path: ReadonlySet<number>,
    depth: number,
  ) => {
    if (path.has(nodeIdx) || depth > MAX_GLB_NODE_DEPTH) {
      throw new Error('invalid-glb');
    }
    nodeVisits += 1;
    if (nodeVisits > MAX_GLB_NODE_VISITS) throw new Error('invalid-glb');
    const node = nodes[nodeIdx];
    if (!node) return;
    const nextPath = new Set(path).add(nodeIdx);
    const world = multiplyMat4(parentWorld, nodeLocalMatrix(node));
    const nMat = normalMatrix3(world);

    if (typeof node.mesh === 'number') {
      const mesh = meshes[node.mesh];
      for (const primitive of mesh?.primitives ?? []) {
        const mode = typeof primitive.mode === 'number' ? primitive.mode : 4;
        if (mode !== 4) {
          throw new Error('requires-loader');
        }
        const posAcc = accessors[primitive.attributes?.POSITION ?? -1];
        if (!posAcc) continue;
        const remainingVertices = maxVertices - extractedVertices;
        const localPos = readFloatVec3(
          bin,
          bufferViews,
          posAcc,
          remainingVertices,
        );
        extractedVertices += posAcc.count;
        const positions = new Float32Array(localPos.length);
        for (let i = 0; i < localPos.length; i += 3) {
          const x = localPos[i]!;
          const y = localPos[i + 1]!;
          const z = localPos[i + 2]!;
          positions[i] = world[0]! * x + world[4]! * y + world[8]! * z + world[12]!;
          positions[i + 1] = world[1]! * x + world[5]! * y + world[9]! * z + world[13]!;
          positions[i + 2] = world[2]! * x + world[6]! * y + world[10]! * z + world[14]!;
        }

        const idxAcc =
          typeof primitive.indices === 'number'
            ? accessors[primitive.indices]
            : undefined;
        const parsedIdx = idxAcc
          ? readIndices(bin, bufferViews, idxAcc)
          : undefined;
        if (parsedIdx) {
          for (const index of parsedIdx.array) {
            if (index >= posAcc.count) throw new Error('invalid-glb');
          }
        }

        const normAcc =
          typeof primitive.attributes?.NORMAL === 'number'
            ? accessors[primitive.attributes.NORMAL]
            : undefined;
        let normals: Float32Array;
        if (normAcc) {
          if (normAcc.count !== posAcc.count) {
            throw new Error('invalid-glb');
          }
          const localNorm = readFloatVec3(
            bin,
            bufferViews,
            normAcc,
            posAcc.count,
          );
          normals = new Float32Array(localNorm.length);
          for (let i = 0; i < localNorm.length; i += 3) {
            const nx = localNorm[i]!;
            const ny = localNorm[i + 1]!;
            const nz = localNorm[i + 2]!;
            const tx = nMat[0]! * nx + nMat[3]! * ny + nMat[6]! * nz;
            const ty = nMat[1]! * nx + nMat[4]! * ny + nMat[7]! * nz;
            const tz = nMat[2]! * nx + nMat[5]! * ny + nMat[8]! * nz;
            const len = Math.hypot(tx, ty, tz) || 1;
            normals[i] = tx / len;
            normals[i + 1] = ty / len;
            normals[i + 2] = tz / len;
          }
        } else {
          normals = computeFlatNormals(positions, parsedIdx?.array);
        }

        const mat =
          typeof primitive.material === 'number'
            ? materials[primitive.material]
            : undefined;
        const factor = mat?.pbrMetallicRoughness?.baseColorFactor;
        const color: [number, number, number] =
          Array.isArray(factor) && factor.length >= 3
            ? [
                Math.max(0, Math.min(1, Number(factor[0]))),
                Math.max(0, Math.min(1, Number(factor[1]))),
                Math.max(0, Math.min(1, Number(factor[2]))),
              ]
            : [0.77, 0.76, 0.74];

        extracted.push({
          name: mesh?.name || node.name || 'glb_part',
          materialName: mat?.name ?? '',
          color,
          positions: positions.buffer as ArrayBuffer,
          normals: normals.buffer as ArrayBuffer,
          indices: parsedIdx ? (parsedIdx.array.buffer as ArrayBuffer) : null,
          indexIsUint32: parsedIdx?.isUint32 ?? false,
        });
      }
    }

    for (const child of node.children ?? []) {
      if (!isNonNegativeInteger(child)) throw new Error('invalid-glb');
      visitNode(child, world, nextPath, depth + 1);
    }
  };

  const identity = Float64Array.from([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    0, 0, 0, 1,
  ]);
  const roots = json.scenes?.[json.scene ?? 0]?.nodes ??
    (nodes.length ? [0] : []);
  for (const rootIdx of roots) {
    if (!isNonNegativeInteger(rootIdx)) throw new Error('invalid-glb');
    visitNode(rootIdx, identity, new Set(), 0);
  }
  if (!extracted.length) throw new Error('requires-loader');
  return { meshes: extracted, triangleCount };
}
