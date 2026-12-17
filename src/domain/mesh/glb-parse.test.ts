import { describe, expect, it } from 'vitest';
import { extractGlbGeometry } from './glb-parse';

function buildMinimalGlb(jsonObj: Record<string, unknown>, binBytes: Uint8Array): ArrayBuffer {
  const jsonText = JSON.stringify(jsonObj);
  const rawJson = new TextEncoder().encode(jsonText);
  const jsonPad = (4 - (rawJson.length % 4)) % 4;
  const jsonChunkLen = rawJson.length + jsonPad;
  const binPad = (4 - (binBytes.length % 4)) % 4;
  const binChunkLen = binBytes.length + binPad;
  const totalLen = 12 + 8 + jsonChunkLen + 8 + binChunkLen;

  const out = new ArrayBuffer(totalLen);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);

  view.setUint32(0, 0x46546c67, true); // glTF
  view.setUint32(4, 2, true);
  view.setUint32(8, totalLen, true);

  view.setUint32(12, jsonChunkLen, true);
  view.setUint32(16, 0x4e4f534a, true); // JSON
  bytes.set(rawJson, 20);
  bytes.fill(0x20, 20 + rawJson.length, 20 + jsonChunkLen);

  const binHeader = 20 + jsonChunkLen;
  view.setUint32(binHeader, binChunkLen, true);
  view.setUint32(binHeader + 4, 0x004e4942, true); // BIN
  bytes.set(binBytes, binHeader + 8);
  return out;
}

describe('extractGlbGeometry', () => {
  it('extracts positions, computed normals, node translation, and material color off-thread', () => {
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const indices = new Uint16Array([0, 1, 2]);
    const bin = new Uint8Array(verts.byteLength + indices.byteLength);
    bin.set(new Uint8Array(verts.buffer), 0);
    bin.set(new Uint8Array(indices.buffer), verts.byteLength);

    const glb = buildMinimalGlb(
      {
        asset: { version: '2.0' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: 'Armour', mesh: 0, translation: [10, 0, 0] }],
        materials: [
          {
            name: 'ClothMat',
            pbrMetallicRoughness: { baseColorFactor: [0.2, 0.4, 0.8, 1] },
          },
        ],
        meshes: [
          {
            name: 'BodyMesh',
            primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }],
          },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: verts.byteLength },
          { buffer: 0, byteOffset: verts.byteLength, byteLength: indices.byteLength },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
          { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        ],
      },
      bin,
    );

    const scene = extractGlbGeometry(glb, 100);
    expect(scene.triangleCount).toBe(1);
    expect(scene.meshes).toHaveLength(1);
    const part = scene.meshes[0]!;
    expect(part.materialName).toBe('ClothMat');
    expect(part.color[2]).toBeCloseTo(0.8);
    expect(Array.from(new Float32Array(part.positions))).toEqual([
      10, 0, 0, 11, 0, 0, 10, 1, 0,
    ]);
    expect(Array.from(new Float32Array(part.normals))).toEqual([
      0, 0, 1, 0, 0, 1, 0, 0, 1,
    ]);
  });

  it('rejects GLB models exceeding the viewer triangle ceiling', () => {
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const glb = buildMinimalGlb(
      {
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: verts.byteLength }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
      },
      new Uint8Array(verts.buffer),
    );
    expect(() => extractGlbGeometry(glb, 0)).toThrow('too-many-triangles');
  });

  it('requests main-thread loader fallback when skinned VRM/textured GLB is encountered', () => {
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const glb = buildMinimalGlb(
      {
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        skins: [{}],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: verts.byteLength }],
        accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
      },
      new Uint8Array(verts.buffer),
    );
    expect(() => extractGlbGeometry(glb, 100)).toThrow('requires-loader');
  });

  it('rejeita POSITION gigante sem alocar pelo count declarado', () => {
    // 3 índices (1 triângulo, dentro do teto) mas POSITION declara
    // 1 milhão de vértices: sem teto de vértices o parser alocava
    // pelo count antes de qualquer validação do chunk binário.
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const indices = new Uint16Array([0, 1, 2]);
    const bin = new Uint8Array(verts.byteLength + indices.byteLength);
    bin.set(new Uint8Array(verts.buffer), 0);
    bin.set(new Uint8Array(indices.buffer), verts.byteLength);
    const glb = buildMinimalGlb(
      {
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [
          { primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: verts.byteLength },
          {
            buffer: 0,
            byteOffset: verts.byteLength,
            byteLength: indices.byteLength,
          },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 1_000_000, type: 'VEC3' },
          { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        ],
      },
      bin,
    );
    expect(() => extractGlbGeometry(glb, 100)).toThrow('too-many-vertices');
  });

  it('rejeita accessor que aponta para fora do chunk binário', () => {
    const verts = new Float32Array([0, 0, 0]);
    const glb = buildMinimalGlb(
      {
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: verts.byteLength },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
        ],
      },
      new Uint8Array(verts.buffer),
    );
    expect(() => extractGlbGeometry(glb, 100)).toThrow('invalid-glb');
  });

  it('rejeita ciclo de nós em vez de recursão infinita', () => {
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const glb = buildMinimalGlb(
      {
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ children: [1] }, { children: [0], mesh: 0 }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: verts.byteLength },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
        ],
      },
      new Uint8Array(verts.buffer),
    );
    expect(() => extractGlbGeometry(glb, 100)).toThrow('invalid-glb');
  });

  it('rejeita índice fora do intervalo de vértices', () => {
    const verts = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
    const indices = new Uint16Array([0, 1, 99]);
    const bin = new Uint8Array(verts.byteLength + indices.byteLength);
    bin.set(new Uint8Array(verts.buffer), 0);
    bin.set(new Uint8Array(indices.buffer), verts.byteLength);
    const glb = buildMinimalGlb(
      {
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ mesh: 0 }],
        meshes: [
          { primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] },
        ],
        bufferViews: [
          { buffer: 0, byteOffset: 0, byteLength: verts.byteLength },
          {
            buffer: 0,
            byteOffset: verts.byteLength,
            byteLength: indices.byteLength,
          },
        ],
        accessors: [
          { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
          { bufferView: 1, componentType: 5123, count: 3, type: 'SCALAR' },
        ],
      },
      bin,
    );
    expect(() => extractGlbGeometry(glb, 100)).toThrow('invalid-glb');
  });
});
