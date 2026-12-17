/**
 * Minimal bounding-volume hierarchy over mesh triangles so 3D picking and
 * brush raycasts stop scanning every triangle on each `pointermove`
 * (Etapa 4). Pure domain code: positions/indices in, nearest hit out.
 * Build is O(n log n) once per geometry; queries visit O(log n) nodes in
 * the common case instead of O(n) triangles.
 */

export type BvhRay = {
  origin: readonly [number, number, number];
  direction: readonly [number, number, number];
};

export type BvhHit = {
  /** Ray parameter at the hit (world units when direction is normalized). */
  distance: number;
  point: [number, number, number];
  faceIndex: number;
  materialIndex: number;
};

export type BvhGroup = {
  /** First index (in index units, i.e. 3 per triangle). */
  start: number;
  count: number;
  materialIndex: number;
};

type BvhNode = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  left?: BvhNode;
  right?: BvhNode;
  /** Triangle indices for leaf nodes. */
  faces?: number[];
};

export type TriangleBvh = {
  positions: ArrayLike<number>;
  indices: ArrayLike<number> | null;
  groups: readonly BvhGroup[];
  triangleCount: number;
  root: BvhNode | null;
};

const LEAF_SIZE = 8;

function vertex(
  positions: ArrayLike<number>,
  indices: ArrayLike<number> | null,
  face: number,
  corner: number,
  axis: number,
): number {
  const vertexIndex = indices
    ? (indices[face * 3 + corner] ?? 0)
    : face * 3 + corner;
  return positions[vertexIndex * 3 + axis] ?? Number.NaN;
}

export function buildTriangleBvh(
  positions: ArrayLike<number>,
  indices?: ArrayLike<number> | null,
  groups: readonly BvhGroup[] = [],
): TriangleBvh {
  const triangleCount = Math.floor(
    (indices ? indices.length : Math.floor(positions.length / 3)) / 3,
  );
  const bvh: TriangleBvh = {
    positions,
    indices: indices ?? null,
    groups,
    triangleCount,
    root: null,
  };
  if (triangleCount === 0) return bvh;

  // Triangle centroids, computed once for median splits.
  const centroids = new Float32Array(triangleCount * 3);
  for (let face = 0; face < triangleCount; face += 1) {
    for (let axis = 0; axis < 3; axis += 1) {
      centroids[face * 3 + axis] =
        (vertex(positions, bvh.indices, face, 0, axis) +
          vertex(positions, bvh.indices, face, 1, axis) +
          vertex(positions, bvh.indices, face, 2, axis)) /
        3;
    }
  }

  // In-place median partition (quickselect) over one shared face array:
  // the previous sort-and-slice build was O(n log^2 n) with an allocation
  // per node, which cost seconds at catalog-model sizes before the first
  // hover could use the tree at all.
  const faces = new Int32Array(triangleCount);
  for (let face = 0; face < triangleCount; face += 1) faces[face] = face;

  const centroidAt = (slot: number, axis: number) =>
    centroids[faces[slot]! * 3 + axis]!;

  function nthElement(start: number, end: number, nth: number, axis: number) {
    let lo = start;
    let hi = end - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      // Median-of-three pivot value.
      const a = centroidAt(lo, axis);
      const b = centroidAt(mid, axis);
      const c = centroidAt(hi, axis);
      const pivot =
        a < b ? (b < c ? b : a < c ? c : a) : a < c ? a : b < c ? c : b;
      let lt = lo;
      let gt = hi;
      let i = lo;
      while (i <= gt) {
        const value = centroidAt(i, axis);
        if (value < pivot) {
          const tmp = faces[lt]!;
          faces[lt] = faces[i]!;
          faces[i] = tmp;
          lt += 1;
          i += 1;
        } else if (value > pivot) {
          const tmp = faces[gt]!;
          faces[gt] = faces[i]!;
          faces[i] = tmp;
          gt -= 1;
        } else {
          i += 1;
        }
      }
      if (nth < lt) hi = lt - 1;
      else if (nth > gt) lo = gt + 1;
      else return;
    }
  }

  const build = (start: number, end: number): BvhNode => {
    const node: BvhNode = {
      minX: Infinity,
      minY: Infinity,
      minZ: Infinity,
      maxX: -Infinity,
      maxY: -Infinity,
      maxZ: -Infinity,
    };
    const cMin = [Infinity, Infinity, Infinity];
    const cMax = [-Infinity, -Infinity, -Infinity];
    for (let slot = start; slot < end; slot += 1) {
      const face = faces[slot]!;
      for (let corner = 0; corner < 3; corner += 1) {
        const x = vertex(positions, bvh.indices, face, corner, 0);
        const y = vertex(positions, bvh.indices, face, corner, 1);
        const z = vertex(positions, bvh.indices, face, corner, 2);
        if (x < node.minX) node.minX = x;
        if (y < node.minY) node.minY = y;
        if (z < node.minZ) node.minZ = z;
        if (x > node.maxX) node.maxX = x;
        if (y > node.maxY) node.maxY = y;
        if (z > node.maxZ) node.maxZ = z;
      }
      for (let axis = 0; axis < 3; axis += 1) {
        const c = centroids[face * 3 + axis]!;
        if (c < cMin[axis]!) cMin[axis] = c;
        if (c > cMax[axis]!) cMax[axis] = c;
      }
    }
    if (end - start <= LEAF_SIZE) {
      node.faces = Array.from(faces.subarray(start, end));
      return node;
    }
    let axis = 0;
    let extent = -Infinity;
    for (let a = 0; a < 3; a += 1) {
      const e = cMax[a]! - cMin[a]!;
      if (e > extent) {
        extent = e;
        axis = a;
      }
    }
    if (!(extent > 0)) {
      node.faces = Array.from(faces.subarray(start, end));
      return node;
    }
    const mid = start + Math.floor((end - start) / 2);
    nthElement(start, end, mid, axis);
    node.left = build(start, mid);
    node.right = build(mid, end);
    return node;
  };

  bvh.root = build(0, triangleCount);
  return bvh;
}

function rayBoxDistance(
  node: BvhNode,
  ray: BvhRay,
  maxDistance: number,
): number | null {
  let tMin = 0;
  let tMax = maxDistance;
  const mins = [node.minX, node.minY, node.minZ];
  const maxs = [node.maxX, node.maxY, node.maxZ];
  for (let axis = 0; axis < 3; axis += 1) {
    const origin = ray.origin[axis]!;
    const direction = ray.direction[axis]!;
    if (Math.abs(direction) < 1e-15) {
      if (origin < mins[axis]! || origin > maxs[axis]!) return null;
      continue;
    }
    const inv = 1 / direction;
    let t0 = (mins[axis]! - origin) * inv;
    let t1 = (maxs[axis]! - origin) * inv;
    if (t0 > t1) [t0, t1] = [t1, t0];
    if (t0 > tMin) tMin = t0;
    if (t1 < tMax) tMax = t1;
    if (tMax < tMin) return null;
  }
  return tMin;
}

function materialIndexFor(bvh: TriangleBvh, faceIndex: number): number {
  const indexStart = faceIndex * 3;
  for (const group of bvh.groups) {
    if (indexStart >= group.start && indexStart < group.start + group.count) {
      return group.materialIndex;
    }
  }
  return 0;
}

export function intersectTriangleBvh(
  bvh: TriangleBvh,
  ray: BvhRay,
): BvhHit | null {
  if (!bvh.root) return null;
  const { positions, indices } = bvh;
  const [ox, oy, oz] = ray.origin;
  const [dx, dy, dz] = ray.direction;
  let bestDistance = Infinity;
  let bestFace = -1;

  const visit = (node: BvhNode) => {
    if (rayBoxDistance(node, ray, bestDistance) === null) return;
    if (node.faces) {
      for (const face of node.faces) {
        const ax = vertex(positions, indices, face, 0, 0);
        const ay = vertex(positions, indices, face, 0, 1);
        const az = vertex(positions, indices, face, 0, 2);
        const e1x = vertex(positions, indices, face, 1, 0) - ax;
        const e1y = vertex(positions, indices, face, 1, 1) - ay;
        const e1z = vertex(positions, indices, face, 1, 2) - az;
        const e2x = vertex(positions, indices, face, 2, 0) - ax;
        const e2y = vertex(positions, indices, face, 2, 1) - ay;
        const e2z = vertex(positions, indices, face, 2, 2) - az;
        const px = dy * e2z - dz * e2y;
        const py = dz * e2x - dx * e2z;
        const pz = dx * e2y - dy * e2x;
        const det = e1x * px + e1y * py + e1z * pz;
        if (Math.abs(det) < 1e-15) continue;
        const inv = 1 / det;
        const tx = ox - ax;
        const ty = oy - ay;
        const tz = oz - az;
        const u = (tx * px + ty * py + tz * pz) * inv;
        if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y;
        const qy = tz * e1x - tx * e1z;
        const qz = tx * e1y - ty * e1x;
        const v = (dx * qx + dy * qy + dz * qz) * inv;
        if (v < 0 || u + v > 1) continue;
        const distance = (e2x * qx + e2y * qy + e2z * qz) * inv;
        if (distance > 0 && distance < bestDistance) {
          bestDistance = distance;
          bestFace = face;
        }
      }
      return;
    }
    // Nearer child first so bestDistance tightens early and prunes the
    // far subtree instead of scanning both.
    const leftDistance = node.left
      ? rayBoxDistance(node.left, ray, bestDistance)
      : null;
    const rightDistance = node.right
      ? rayBoxDistance(node.right, ray, bestDistance)
      : null;
    if (
      leftDistance !== null &&
      (rightDistance === null || leftDistance <= rightDistance)
    ) {
      visit(node.left!);
      if (node.right) visit(node.right);
    } else {
      if (node.right) visit(node.right);
      if (node.left) visit(node.left);
    }
  };

  visit(bvh.root);
  if (bestFace < 0) return null;
  return {
    distance: bestDistance,
    point: [
      ox + dx * bestDistance,
      oy + dy * bestDistance,
      oz + dz * bestDistance,
    ],
    faceIndex: bestFace,
    materialIndex: materialIndexFor(bvh, bestFace),
  };
}
