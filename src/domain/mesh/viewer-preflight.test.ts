import { describe, expect, it } from 'vitest';
import {
  assertViewerMeshWithinCeiling,
  countStlTriangles,
} from './viewer-preflight';

function binaryStl(triangles: number): ArrayBuffer {
  const buffer = new ArrayBuffer(84 + triangles * 50);
  new DataView(buffer).setUint32(80, triangles, true);
  return buffer;
}

function asciiStl(triangles: number): ArrayBuffer {
  const facet =
    ' facet normal 0 0 1\n  outer loop\n   vertex 0 0 0\n   vertex 1 0 0\n   vertex 0 1 0\n  endloop\n endfacet\n';
  const text = `solid teste\n${facet.repeat(triangles)}endsolid teste\n`;
  return new TextEncoder().encode(text).buffer as ArrayBuffer;
}

function glbWithTriangles(triangles: number): ArrayBuffer {
  const json = JSON.stringify({
    accessors: [{ count: triangles * 3 }],
    meshes: [{ primitives: [{ indices: 0, attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
  });
  const jsonBytes = new TextEncoder().encode(json);
  const padded = Math.ceil(jsonBytes.length / 4) * 4;
  const buffer = new ArrayBuffer(12 + 8 + padded);
  const view = new DataView(buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, buffer.byteLength, true);
  view.setUint32(12, padded, true);
  view.setUint32(16, 0x4e4f534a, true);
  new Uint8Array(buffer, 20).set(jsonBytes);
  for (let i = 20 + jsonBytes.length; i < buffer.byteLength; i += 1) {
    view.setUint8(i, 0x20);
  }
  return buffer;
}

describe('viewer mesh preflight (fallback sem worker)', () => {
  it('conta triângulos de STL binário pelo cabeçalho, sem parsear', () => {
    expect(countStlTriangles(binaryStl(12))).toBe(12);
    expect(() =>
      assertViewerMeshWithinCeiling('stl', binaryStl(3), 2),
    ).toThrow('too-many-triangles');
    expect(() =>
      assertViewerMeshWithinCeiling('stl', binaryStl(2), 2),
    ).not.toThrow();
  });

  it('conta triângulos de STL ASCII pelos endfacet', () => {
    expect(countStlTriangles(asciiStl(4))).toBe(4);
    expect(() =>
      assertViewerMeshWithinCeiling('stl', asciiStl(4), 3),
    ).toThrow('too-many-triangles');
  });

  it('aplica o mesmo teto a GLB/VRM pelo inspect do JSON', () => {
    expect(() =>
      assertViewerMeshWithinCeiling('glb', glbWithTriangles(10), 5),
    ).toThrow('too-many-triangles');
    expect(() =>
      assertViewerMeshWithinCeiling('vrm', glbWithTriangles(5), 5),
    ).not.toThrow();
  });

  it('arquivo que não dá para contar não passa em silêncio', () => {
    expect(() =>
      assertViewerMeshWithinCeiling('stl', new ArrayBuffer(10), 100),
    ).toThrow('invalid-model');
    expect(() =>
      assertViewerMeshWithinCeiling('glb', new ArrayBuffer(10), 100),
    ).toThrow();
  });
});
