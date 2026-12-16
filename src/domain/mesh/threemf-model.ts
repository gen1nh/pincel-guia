import {
  combineMeshMetricsParts,
  createMeshMetricsAccumulator,
  type MeshMetrics,
  type MeshMetricsPart,
  type MeshUnit,
} from './mesh-metrics';
import { normalizeThreeMfUnit } from './threemf-archive';

/**
 * Pure 3MF geometry reader for the budget estimator: given the unzipped
 * package parts, walks build items → objects → components/meshes and
 * feeds the shared metrics accumulator, applying 3MF transforms.
 *
 * Why not ThreeMFLoader? It needs `DOMParser`, which does not exist in a
 * Web Worker, so it could only parse on the main thread and freeze the
 * tab (Etapa 4). This reader covers the geometry the estimator needs —
 * root + sub-model parts, component references (including production
 * `p:path`), transforms and units — and runs in the mesh worker with a
 * real timeout/cancel. Materials/textures/slices are ignored, as they
 * were by the metrics path before.
 */

export type ThreeMfModelResult = {
  metrics: MeshMetrics;
  detectedUnit: MeshUnit;
  nonStandardUnit?: string;
};

/** 3MF transform: 12 numbers, column-major 3×3 plus translation. */
type Transform = readonly number[];

const IDENTITY: Transform = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const MAX_COMPONENT_DEPTH = 32;

type ComponentRef = {
  objectId: string;
  path?: string;
  transform: Transform;
};

type ModelObject = {
  id: string;
  vertices: number[];
  triangles: number[];
  components: ComponentRef[];
};

type ModelFile = {
  unit: MeshUnit;
  nonStandardUnit?: string;
  objects: Map<string, ModelObject>;
  buildItems: ComponentRef[];
};

function invalidGeometry(): RangeError {
  return new RangeError('invalid-geometry');
}

function parseTransform(raw: string | undefined): Transform {
  if (!raw) return IDENTITY;
  const parts = raw.trim().split(/\s+/).map(Number);
  if (parts.length !== 12 || parts.some((value) => !Number.isFinite(value))) {
    throw invalidGeometry();
  }
  return parts;
}

/** Returns outer ∘ inner (apply inner first, then outer). */
function composeTransform(outer: Transform, inner: Transform): Transform {
  // Rows of the 3×4 matrix: [t0 t3 t6 t9] / [t1 t4 t7 t10] / [t2 t5 t8 t11]
  const row = (t: Transform, r: number) => [
    t[r]!,
    t[r + 3]!,
    t[r + 6]!,
    t[r + 9]!,
  ];
  const result = new Array<number>(12);
  for (let r = 0; r < 3; r += 1) {
    const o = row(outer, r);
    for (let c = 0; c < 3; c += 1) {
      result[r + c * 3] =
        o[0]! * inner[c * 3]! +
        o[1]! * inner[c * 3 + 1]! +
        o[2]! * inner[c * 3 + 2]!;
    }
    result[r + 9] =
      o[0]! * inner[9]! + o[1]! * inner[10]! + o[2]! * inner[11]! + o[3]!;
  }
  return result;
}

function applyTransform(
  t: Transform,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  return [
    t[0]! * x + t[3]! * y + t[6]! * z + t[9]!,
    t[1]! * x + t[4]! * y + t[7]! * z + t[10]!,
    t[2]! * x + t[5]! * y + t[8]! * z + t[11]!,
  ];
}

const TAG_PATTERN =
  /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
const ATTR_PATTERN = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

function parseAttributes(raw: string): Map<string, string> {
  const attrs = new Map<string, string>();
  for (const match of raw.matchAll(ATTR_PATTERN)) {
    attrs.set(match[1]!.toLowerCase(), match[2] ?? match[3] ?? '');
  }
  return attrs;
}

function parseModelXml(xml: string): ModelFile {
  // Comments/CDATA may contain tag-like text; they carry no geometry.
  const cleaned = xml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '');
  const objects = new Map<string, ModelObject>();
  const buildItems: ComponentRef[] = [];
  let unit: MeshUnit = 'mm';
  let nonStandardUnit: string | undefined;
  let current: ModelObject | undefined;
  const stack: string[] = [];

  for (const match of cleaned.matchAll(TAG_PATTERN)) {
    const closing = match[1] === '/';
    const rawName = match[2]!.toLowerCase();
    const name = rawName.slice(rawName.lastIndexOf(':') + 1);
    const selfClosing = match[4] === '/';
    if (closing) {
      const at = stack.lastIndexOf(name);
      if (at >= 0) stack.length = at;
      if (name === 'object') current = undefined;
      continue;
    }
    const attrs = parseAttributes(match[3] ?? '');
    switch (name) {
      case 'model': {
        const detected = normalizeThreeMfUnit(attrs.get('unit'));
        unit = detected.unit;
        nonStandardUnit = detected.nonStandardUnit;
        break;
      }
      case 'object': {
        const id = attrs.get('id');
        if (id !== undefined && stack.includes('resources')) {
          current = { id, vertices: [], triangles: [], components: [] };
          objects.set(id, current);
        }
        break;
      }
      case 'vertex': {
        if (current && stack.includes('mesh')) {
          current.vertices.push(
            Number(attrs.get('x')),
            Number(attrs.get('y')),
            Number(attrs.get('z')),
          );
        }
        break;
      }
      case 'triangle': {
        if (current && stack.includes('mesh')) {
          current.triangles.push(
            Number(attrs.get('v1')),
            Number(attrs.get('v2')),
            Number(attrs.get('v3')),
          );
        }
        break;
      }
      case 'component': {
        const objectId = attrs.get('objectid');
        if (current && objectId !== undefined) {
          current.components.push({
            objectId,
            path: attrs.get('p:path') ?? attrs.get('path'),
            transform: parseTransform(attrs.get('transform')),
          });
        }
        break;
      }
      case 'item': {
        const objectId = attrs.get('objectid');
        if (objectId !== undefined && stack.includes('build')) {
          buildItems.push({
            objectId,
            path: attrs.get('p:path') ?? attrs.get('path'),
            transform: parseTransform(attrs.get('transform')),
          });
        }
        break;
      }
      default:
        break;
    }
    if (!selfClosing) stack.push(name);
    else if (name === 'object') current = undefined;
  }

  return { unit, nonStandardUnit, objects, buildItems };
}

function normalizePartName(name: string): string {
  return name.replace(/\\/g, '/').replace(/^\//, '').toLowerCase();
}

export function parseThreeMfModelMetrics(
  files: Readonly<Record<string, Uint8Array>>,
  maxTriangles: number,
): ThreeMfModelResult {
  const partsByName = new Map<string, Uint8Array>();
  for (const [name, bytes] of Object.entries(files)) {
    partsByName.set(normalizePartName(name), bytes);
  }
  const modelNames = [...partsByName.keys()].filter((name) =>
    name.endsWith('.model'),
  );
  const rootName =
    modelNames.find((name) => /^3d\/[^/]+\.model$/.test(name)) ??
    modelNames.sort((a, b) => a.length - b.length)[0];
  if (!rootName) throw invalidGeometry();

  const parsedCache = new Map<string, ModelFile>();
  const loadModel = (name: string): ModelFile => {
    const cached = parsedCache.get(name);
    if (cached) return cached;
    const bytes = partsByName.get(name);
    if (!bytes) throw invalidGeometry();
    const parsed = parseModelXml(new TextDecoder().decode(bytes));
    parsedCache.set(name, parsed);
    return parsed;
  };

  const root = loadModel(rootName);
  const metricParts: MeshMetricsPart[] = [];
  let totalTriangles = 0;

  const visit = (
    fileName: string,
    ref: ComponentRef,
    parentTransform: Transform,
    depth: number,
    visiting: ReadonlySet<string>,
  ) => {
    if (depth > MAX_COMPONENT_DEPTH) throw invalidGeometry();
    const targetFile = ref.path ? normalizePartName(ref.path) : fileName;
    const key = `${targetFile}#${ref.objectId}`;
    if (visiting.has(key)) throw invalidGeometry();
    const model = loadModel(targetFile);
    const object = model.objects.get(ref.objectId);
    if (!object) throw invalidGeometry();
    const transform = composeTransform(parentTransform, ref.transform);
    const nextVisiting = new Set(visiting).add(key);

    if (object.triangles.length > 0) {
      const triangleCount = Math.floor(object.triangles.length / 3);
      totalTriangles += triangleCount;
      if (totalTriangles > maxTriangles) {
        throw new RangeError('too-many-triangles');
      }
      const vertexCount = Math.floor(object.vertices.length / 3);
      const transformed = new Float64Array(object.vertices.length);
      for (let i = 0; i < vertexCount; i += 1) {
        const [x, y, z] = applyTransform(
          transform,
          object.vertices[i * 3]!,
          object.vertices[i * 3 + 1]!,
          object.vertices[i * 3 + 2]!,
        );
        transformed[i * 3] = x;
        transformed[i * 3 + 1] = y;
        transformed[i * 3 + 2] = z;
      }
      const accumulator = createMeshMetricsAccumulator();
      try {
        for (let t = 0; t < triangleCount; t += 1) {
          const indices = [
            object.triangles[t * 3]!,
            object.triangles[t * 3 + 1]!,
            object.triangles[t * 3 + 2]!,
          ];
          for (const index of indices) {
            if (!Number.isInteger(index) || index < 0 || index >= vertexCount) {
              throw invalidGeometry();
            }
          }
          const [a, b, c] = indices as [number, number, number];
          accumulator.addTriangle(
            transformed[a * 3]!,
            transformed[a * 3 + 1]!,
            transformed[a * 3 + 2]!,
            transformed[b * 3]!,
            transformed[b * 3 + 1]!,
            transformed[b * 3 + 2]!,
            transformed[c * 3]!,
            transformed[c * 3 + 1]!,
            transformed[c * 3 + 2]!,
          );
        }
      } catch (caught) {
        if (
          caught instanceof RangeError &&
          (caught.message === 'invalid-geometry' ||
            caught.message === 'too-many-triangles')
        ) {
          throw caught;
        }
        // Accumulator rejects NaN/Infinity vertices with its own message.
        throw invalidGeometry();
      }
      metricParts.push(accumulator.finishPart());
    }

    for (const component of object.components) {
      visit(targetFile, component, transform, depth + 1, nextVisiting);
    }
  };

  if (root.buildItems.length > 0) {
    for (const item of root.buildItems) {
      visit(rootName, item, IDENTITY, 0, new Set());
    }
  } else {
    // No build section: measure objects nobody references as a component.
    const referenced = new Set<string>();
    for (const object of root.objects.values()) {
      for (const component of object.components) {
        if (!component.path) referenced.add(component.objectId);
      }
    }
    for (const object of root.objects.values()) {
      if (referenced.has(object.id)) continue;
      if (object.triangles.length === 0 && object.components.length === 0) {
        continue;
      }
      visit(
        rootName,
        { objectId: object.id, transform: IDENTITY },
        IDENTITY,
        0,
        new Set(),
      );
    }
  }

  return {
    metrics: combineMeshMetricsParts(metricParts),
    detectedUnit: root.unit,
    nonStandardUnit: root.nonStandardUnit,
  };
}
