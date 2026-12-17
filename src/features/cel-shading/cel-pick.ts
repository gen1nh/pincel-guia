import * as THREE from 'three';
import {
  buildTriangleBvh,
  intersectTriangleBvh,
  type TriangleBvh,
} from '../../domain/mesh/triangle-bvh';

/**
 * BVH-backed picking for the 3D cel viewer (revisão 17/12). Hover and
 * free-brush used `Raycaster.intersectObjects` on every `pointermove`,
 * scanning every triangle of every painted mesh; the domain BVH existed
 * but had no consumer. Each mesh gets a lazily built BVH in its local
 * space (cached per mesh), the world ray is transformed into that space,
 * and hits come back sorted by world distance.
 *
 * Skinned meshes: the viewer pose is static after load (bones are posed
 * once, only the camera orbits), so skinned vertex positions are baked
 * once via `getVertexPosition` — the same local space three's own
 * SkinnedMesh raycast tests against. Morph-target geometry keeps the
 * three.js raycast fallback, as does anything without a position
 * attribute. BVH intersection is double-sided; for closed meshes the
 * nearest hit is the same face three would report, and for open meshes
 * painting the back face is the friendlier behavior.
 */

export type PaintedMeshHit = {
  mesh: THREE.Mesh;
  point: THREE.Vector3;
  distance: number;
  faceIndex: number;
  materialIndex: number;
};

const bvhCache = new WeakMap<THREE.Mesh, TriangleBvh | null>();

function bakedPositions(mesh: THREE.Mesh): ArrayLike<number> | null {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  if (!position) return null;
  if (geometry.morphAttributes.position?.length) return null;
  const skinned =
    mesh instanceof THREE.SkinnedMesh &&
    geometry.getAttribute('skinIndex') &&
    geometry.getAttribute('skinWeight');
  if (!skinned && position instanceof THREE.BufferAttribute) {
    // Plain (non-interleaved) attribute: the array is already xyz-packed.
    return position.array as ArrayLike<number>;
  }
  const baked = new Float32Array(position.count * 3);
  const vertex = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    if (skinned) {
      (mesh as THREE.SkinnedMesh).getVertexPosition(i, vertex);
    } else {
      vertex.fromBufferAttribute(position, i);
    }
    baked[i * 3] = vertex.x;
    baked[i * 3 + 1] = vertex.y;
    baked[i * 3 + 2] = vertex.z;
  }
  return baked;
}

function bvhFor(mesh: THREE.Mesh): TriangleBvh | null {
  const cached = bvhCache.get(mesh);
  if (cached !== undefined) return cached;
  let bvh: TriangleBvh | null = null;
  const positions = bakedPositions(mesh);
  if (positions) {
    const index = mesh.geometry.getIndex();
    bvh = buildTriangleBvh(
      positions,
      index ? (index.array as ArrayLike<number>) : null,
      mesh.geometry.groups.map((group) => ({
        start: group.start,
        count: group.count,
        materialIndex: group.materialIndex ?? 0,
      })),
    );
    if (bvh.triangleCount === 0) bvh = null;
  }
  bvhCache.set(mesh, bvh);
  return bvh;
}

export function intersectPaintedMeshes(
  meshes: readonly THREE.Mesh[],
  ray: THREE.Ray,
): PaintedMeshHit[] {
  const hits: PaintedMeshHit[] = [];
  const inverse = new THREE.Matrix4();
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const bvh = bvhFor(mesh);
    if (!bvh) {
      const raycaster = new THREE.Raycaster(ray.origin, ray.direction);
      for (const hit of raycaster.intersectObject(mesh, false)) {
        hits.push({
          mesh,
          point: hit.point,
          distance: hit.distance,
          faceIndex: hit.faceIndex ?? -1,
          materialIndex: hit.face?.materialIndex ?? 0,
        });
      }
      continue;
    }
    inverse.copy(mesh.matrixWorld).invert();
    const localOrigin = ray.origin.clone().applyMatrix4(inverse);
    const localDirection = ray.direction
      .clone()
      .transformDirection(inverse);
    const hit = intersectTriangleBvh(bvh, {
      origin: [localOrigin.x, localOrigin.y, localOrigin.z],
      direction: [localDirection.x, localDirection.y, localDirection.z],
    });
    if (!hit) continue;
    const point = new THREE.Vector3(...hit.point).applyMatrix4(
      mesh.matrixWorld,
    );
    hits.push({
      mesh,
      point,
      distance: point.distanceTo(ray.origin),
      faceIndex: hit.faceIndex,
      materialIndex: hit.materialIndex,
    });
  }
  hits.sort((a, b) => a.distance - b.distance);
  return hits;
}
