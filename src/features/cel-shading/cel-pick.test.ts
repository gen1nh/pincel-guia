import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { intersectPaintedMeshes } from './cel-pick';

describe('intersectPaintedMeshes (BVH)', () => {
  it('equivale ao Raycaster do three em malha transformada', () => {
    const geometry = new THREE.SphereGeometry(1, 48, 32);
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    mesh.position.set(2, -1, 0.5);
    mesh.rotation.set(0.4, 0.7, 0.2);
    mesh.scale.set(1.5, 0.8, 2);
    mesh.updateMatrixWorld(true);

    const raycaster = new THREE.Raycaster();
    let hits = 0;
    for (let i = 0; i < 60; i += 1) {
      const origin = new THREE.Vector3(
        2 + Math.sin(i) * 1.1,
        -1 + Math.cos(i * 1.7) * 0.7,
        8,
      );
      const direction = new THREE.Vector3(
        Math.sin(i * 2.3) * 0.2,
        Math.cos(i * 1.3) * 0.2,
        -1,
      ).normalize();
      raycaster.set(origin, direction);
      const expected = raycaster.intersectObject(mesh, false)[0];
      const actual = intersectPaintedMeshes(
        [mesh],
        new THREE.Ray(origin, direction),
      )[0];
      if (!expected) {
        expect(actual).toBeUndefined();
        continue;
      }
      hits += 1;
      expect(actual).toBeDefined();
      expect(actual!.distance).toBeCloseTo(expected.distance, 4);
      expect(actual!.point.distanceTo(expected.point)).toBeLessThan(1e-4);
      expect(actual!.mesh).toBe(mesh);
    }
    expect(hits).toBeGreaterThan(20);
  });

  it('devolve materialIndex do grupo atingido e ordena por distância', () => {
    const positions = new Float32Array([
      -1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0,
    ]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(positions, 3),
    );
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    geometry.addGroup(0, 3, 0);
    geometry.addGroup(3, 3, 1);
    const near = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
    const far = new THREE.Mesh(geometry.clone(), new THREE.MeshBasicMaterial());
    far.position.z = -5;
    near.updateMatrixWorld(true);
    far.updateMatrixWorld(true);

    const hits = intersectPaintedMeshes(
      [far, near],
      new THREE.Ray(
        new THREE.Vector3(-0.5, 0.5, 5),
        new THREE.Vector3(0, 0, -1),
      ),
    );
    expect(hits).toHaveLength(2);
    expect(hits[0]!.mesh).toBe(near);
    expect(hits[0]!.materialIndex).toBe(1);
    expect(hits[0]!.distance).toBeCloseTo(5, 6);
    expect(hits[1]!.distance).toBeCloseTo(10, 6);
  });

  it('sem hit devolve lista vazia', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial(),
    );
    mesh.updateMatrixWorld(true);
    expect(
      intersectPaintedMeshes(
        [mesh],
        new THREE.Ray(
          new THREE.Vector3(10, 10, 5),
          new THREE.Vector3(0, 0, -1),
        ),
      ),
    ).toEqual([]);
  });
});
