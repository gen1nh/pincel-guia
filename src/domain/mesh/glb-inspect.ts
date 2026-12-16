/**
 * Cheap GLB/VRM preflight: reads only the JSON chunk and counts rendered
 * triangles (per node instance) so the viewer can enforce its triangle
 * ceiling *before* GLTFLoader parses geometry/textures on the main
 * thread (Etapa 4). Pure domain code, runs in the mesh worker.
 */

export type GlbInspection = {
  triangleCount: number;
  meshCount: number;
};

type GlbJson = {
  accessors?: Array<{ count?: unknown }>;
  meshes?: Array<{
    primitives?: Array<{
      indices?: unknown;
      mode?: unknown;
      attributes?: Record<string, unknown>;
    }>;
  }>;
  nodes?: Array<{ mesh?: unknown }>;
};

function accessorCount(json: GlbJson, index: unknown): number {
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) {
    throw new Error('invalid-glb');
  }
  const count = json.accessors?.[index]?.count;
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
    throw new Error('invalid-glb');
  }
  return count;
}

function primitiveTriangles(
  json: GlbJson,
  primitive: NonNullable<
    NonNullable<GlbJson['meshes']>[number]['primitives']
  >[number],
): number {
  const mode = typeof primitive.mode === 'number' ? primitive.mode : 4;
  // 0 points, 1 lines, 2 line loop, 3 line strip render no triangles.
  if (mode < 4 || mode > 6) return 0;
  const count =
    primitive.indices !== undefined
      ? accessorCount(json, primitive.indices)
      : accessorCount(json, primitive.attributes?.POSITION);
  if (mode === 4) return Math.floor(count / 3);
  // Triangle strip (5) / fan (6).
  return Math.max(0, count - 2);
}

export function inspectGlbTriangles(buffer: ArrayBuffer): GlbInspection {
  if (buffer.byteLength < 20) throw new Error('invalid-glb');
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67) throw new Error('invalid-glb');
  if (view.getUint32(4, true) !== 2) throw new Error('invalid-glb');
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a) throw new Error('invalid-glb');
  if (20 + jsonLength > buffer.byteLength) throw new Error('invalid-glb');

  let json: GlbJson;
  try {
    json = JSON.parse(
      new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)),
    ) as GlbJson;
  } catch {
    throw new Error('invalid-glb');
  }
  if (!json || typeof json !== 'object') throw new Error('invalid-glb');

  const meshes = Array.isArray(json.meshes) ? json.meshes : [];
  const perMesh = meshes.map((mesh) =>
    (Array.isArray(mesh.primitives) ? mesh.primitives : []).reduce(
      (sum, primitive) => sum + primitiveTriangles(json, primitive),
      0,
    ),
  );

  const nodes = Array.isArray(json.nodes) ? json.nodes : [];
  const instanced = nodes.filter((node) => typeof node.mesh === 'number');
  let triangleCount: number;
  if (instanced.length > 0) {
    triangleCount = 0;
    for (const node of instanced) {
      const meshIndex = node.mesh as number;
      if (
        !Number.isInteger(meshIndex) ||
        meshIndex < 0 ||
        meshIndex >= perMesh.length
      ) {
        throw new Error('invalid-glb');
      }
      triangleCount += perMesh[meshIndex]!;
    }
  } else {
    triangleCount = perMesh.reduce((sum, count) => sum + count, 0);
  }
  if (!Number.isSafeInteger(triangleCount)) throw new Error('invalid-glb');
  return { triangleCount, meshCount: meshes.length };
}
