import { describe, expect, it } from 'vitest';
import { inspectGlbTriangles } from './glb-inspect';

function makeGlb(json: unknown): ArrayBuffer {
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const padded = Math.ceil(jsonBytes.length / 4) * 4;
  const buffer = new ArrayBuffer(12 + 8 + padded);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true); // glTF
  view.setUint32(4, 2, true);
  view.setUint32(8, buffer.byteLength, true);
  view.setUint32(12, padded, true);
  view.setUint32(16, 0x4e4f534a, true); // JSON
  new Uint8Array(buffer, 20).set(jsonBytes);
  for (let i = 20 + jsonBytes.length; i < buffer.byteLength; i += 1) {
    view.setUint8(i, 0x20);
  }
  return buffer;
}

describe('inspectGlbTriangles', () => {
  it('conta triângulos indexados e não indexados por instância de nó', () => {
    const glb = makeGlb({
      accessors: [{ count: 300 }, { count: 90 }, { count: 60 }],
      meshes: [
        { primitives: [{ indices: 0, attributes: { POSITION: 1 } }] },
        { primitives: [{ attributes: { POSITION: 2 } }] },
      ],
      nodes: [{ mesh: 0 }, { mesh: 0 }, { mesh: 1 }, {}],
    });
    // mesh0: 100 tris × 2 nós + mesh1: 20 tris = 220
    expect(inspectGlbTriangles(glb).triangleCount).toBe(220);
  });

  it('sem nós conta cada malha uma vez; strip/fan contam count-2', () => {
    const glb = makeGlb({
      accessors: [{ count: 12 }, { count: 10 }],
      meshes: [
        {
          primitives: [
            { indices: 0, mode: 5, attributes: { POSITION: 0 } },
            { indices: 1, mode: 6, attributes: { POSITION: 0 } },
            { indices: 1, mode: 1, attributes: { POSITION: 0 } },
          ],
        },
      ],
    });
    expect(inspectGlbTriangles(glb).triangleCount).toBe(10 + 8);
  });

  it('rejeita magic errado, JSON truncado e accessor inválido', () => {
    const bad = makeGlb({ meshes: [] });
    new DataView(bad).setUint32(0, 0x12345678, true);
    expect(() => inspectGlbTriangles(bad)).toThrowError('invalid-glb');

    const truncated = makeGlb({ meshes: [] }).slice(0, 16);
    expect(() => inspectGlbTriangles(truncated)).toThrowError('invalid-glb');

    const badAccessor = makeGlb({
      accessors: [{ count: 3 }],
      meshes: [{ primitives: [{ indices: 9, attributes: { POSITION: 0 } }] }],
    });
    expect(() => inspectGlbTriangles(badAccessor)).toThrowError('invalid-glb');

    const nanCount = makeGlb({
      accessors: [{ count: 'muitos' }],
      meshes: [{ primitives: [{ indices: 0, attributes: { POSITION: 0 } }] }],
    });
    expect(() => inspectGlbTriangles(nanCount)).toThrowError('invalid-glb');
  });
});
