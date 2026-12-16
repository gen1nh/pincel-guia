export type MeshMetrics = {
  triangleCount: number;
  volumeCm3: number;
  surfaceAreaCm2: number;
  widthMm: number;
  depthMm: number;
  heightMm: number;
};

export type MeshUnit = 'mm' | 'cm' | 'm' | 'in' | 'micron' | 'ft';

export const meshUnitToMmFactor: Record<MeshUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
  in: 25.4,
  micron: 0.001,
  ft: 304.8,
};

export type PrintTechnology = 'resin' | 'pla' | 'petg' | 'abs';

export type PrintEstimateConfig = {
  technology: PrintTechnology;
  hollowResin: boolean;
  wallThicknessMm: number;
  infillPct: number;
  supportsPct: number;
};

export type PrintMaterialEstimate = {
  technology: PrintTechnology;
  unit: 'mL' | 'g';
  amount: number;
  packageSize: string;
  defaultName: string;
  estimatedPrice: string;
};

const filamentDensity: Record<Exclude<PrintTechnology, 'resin'>, number> = {
  pla: 1.24,
  petg: 1.27,
  abs: 1.04,
};

export function isFiniteMeshMetrics(metrics: MeshMetrics): boolean {
  return (
    Number.isSafeInteger(metrics.triangleCount) &&
    metrics.triangleCount > 0 &&
    Number.isFinite(metrics.volumeCm3) &&
    metrics.volumeCm3 >= 0 &&
    Number.isFinite(metrics.surfaceAreaCm2) &&
    metrics.surfaceAreaCm2 >= 0 &&
    Number.isFinite(metrics.widthMm) &&
    metrics.widthMm >= 0 &&
    Number.isFinite(metrics.depthMm) &&
    metrics.depthMm >= 0 &&
    Number.isFinite(metrics.heightMm) &&
    metrics.heightMm >= 0
  );
}

/** Scales linear mesh dimensions/area/volume when converting STL/3MF units to mm. */
export function scaleMeshMetrics(
  metrics: MeshMetrics,
  unitOrFactor: MeshUnit | number,
): MeshMetrics {
  const factor =
    typeof unitOrFactor === 'number'
      ? unitOrFactor
      : meshUnitToMmFactor[unitOrFactor];
  if (!Number.isFinite(factor) || factor <= 0 || factor === 1) {
    return metrics;
  }
  return {
    triangleCount: metrics.triangleCount,
    volumeCm3: metrics.volumeCm3 * factor ** 3,
    surfaceAreaCm2: metrics.surfaceAreaCm2 * factor ** 2,
    widthMm: metrics.widthMm * factor,
    depthMm: metrics.depthMm * factor,
    heightMm: metrics.heightMm * factor,
  };
}

/**
 * Streaming accumulator for closed-mesh metrics: signed tetrahedron
 * volume, surface area and bounding box, one triangle at a time.
 *
 * This is the only implementation of the formula. `computeMeshMetrics`
 * feeds it from vertex arrays and the mesh worker feeds it straight
 * from the binary STL DataView, so the two paths can never diverge
 * (the worker used to carry an inline copy of this math).
 * Rejects non-finite (`NaN` / `Infinity`) vertices.
 */
export type MeshMetricsAccumulator = {
  addTriangle: (
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    x3: number,
    y3: number,
    z3: number,
  ) => void;
  finish: () => MeshMetrics;
  /** Metrics plus the bounding box, for combining disjoint parts. */
  finishPart: () => MeshMetricsPart;
};

/** One disjoint part of a mesh: metrics (volume already absolute) + bounds. */
export type MeshMetricsPart = {
  metrics: MeshMetrics;
  min: readonly [number, number, number];
  max: readonly [number, number, number];
};

/**
 * Combines disjoint parts (e.g. several 3MF build items): volumes and
 * areas sum per part — so a part with inverted winding cannot cancel
 * another — and the bounding box is the union.
 */
export function combineMeshMetricsParts(
  parts: readonly MeshMetricsPart[],
): MeshMetrics {
  if (parts.length === 0) throw new RangeError('invalid-geometry');
  let triangleCount = 0;
  let volumeCm3 = 0;
  let surfaceAreaCm2 = 0;
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const part of parts) {
    if (!isFiniteMeshMetrics(part.metrics)) {
      throw new RangeError('invalid-geometry');
    }
    triangleCount += part.metrics.triangleCount;
    volumeCm3 += part.metrics.volumeCm3;
    surfaceAreaCm2 += part.metrics.surfaceAreaCm2;
    for (let axis = 0; axis < 3; axis += 1) {
      if (part.min[axis]! < min[axis]!) min[axis] = part.min[axis]!;
      if (part.max[axis]! > max[axis]!) max[axis] = part.max[axis]!;
    }
  }
  const combined: MeshMetrics = {
    triangleCount,
    volumeCm3,
    surfaceAreaCm2,
    widthMm: Math.max(0, max[0] - min[0]),
    depthMm: Math.max(0, max[1] - min[1]),
    heightMm: Math.max(0, max[2] - min[2]),
  };
  if (!isFiniteMeshMetrics(combined)) {
    throw new RangeError('invalid-geometry');
  }
  return combined;
}

export function createMeshMetricsAccumulator(): MeshMetricsAccumulator {
  let triangleCount = 0;
  let signedVolumeMm3 = 0;
  let areaMm2 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const finishPart = (): MeshMetricsPart => {
    const validBox = Number.isFinite(minX) && triangleCount > 0;
    const volumeCm3 = Math.max(0, Math.abs(signedVolumeMm3) / 1000);
    const surfaceAreaCm2 = Math.max(0, areaMm2 / 100);
    if (!Number.isFinite(volumeCm3) || !Number.isFinite(surfaceAreaCm2)) {
      throw new RangeError('Malha 3D gerou dimensões numéricas inválidas.');
    }
    return {
      metrics: {
        triangleCount,
        volumeCm3,
        surfaceAreaCm2,
        widthMm: validBox ? Math.max(0, maxX - minX) : 0,
        depthMm: validBox ? Math.max(0, maxY - minY) : 0,
        heightMm: validBox ? Math.max(0, maxZ - minZ) : 0,
      },
      min: validBox ? [minX, minY, minZ] : [0, 0, 0],
      max: validBox ? [maxX, maxY, maxZ] : [0, 0, 0],
    };
  };

  return {
    addTriangle(x1, y1, z1, x2, y2, z2, x3, y3, z3) {
      if (
        !Number.isFinite(x1) ||
        !Number.isFinite(y1) ||
        !Number.isFinite(z1) ||
        !Number.isFinite(x2) ||
        !Number.isFinite(y2) ||
        !Number.isFinite(z2) ||
        !Number.isFinite(x3) ||
        !Number.isFinite(y3) ||
        !Number.isFinite(z3)
      ) {
        throw new RangeError(
          'Malha 3D contém vértices inválidos (NaN ou infinito).',
        );
      }
      triangleCount += 1;
      if (x1 < minX) minX = x1;
      if (y1 < minY) minY = y1;
      if (z1 < minZ) minZ = z1;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
      if (z1 > maxZ) maxZ = z1;
      if (x2 < minX) minX = x2;
      if (y2 < minY) minY = y2;
      if (z2 < minZ) minZ = z2;
      if (x2 > maxX) maxX = x2;
      if (y2 > maxY) maxY = y2;
      if (z2 > maxZ) maxZ = z2;
      if (x3 < minX) minX = x3;
      if (y3 < minY) minY = y3;
      if (z3 < minZ) minZ = z3;
      if (x3 > maxX) maxX = x3;
      if (y3 > maxY) maxY = y3;
      if (z3 > maxZ) maxZ = z3;

      const cx = y2 * z3 - z2 * y3;
      const cy = z2 * x3 - x2 * z3;
      const cz = x2 * y3 - y2 * x3;
      signedVolumeMm3 += (x1 * cx + y1 * cy + z1 * cz) / 6;

      const abx = x2 - x1;
      const aby = y2 - y1;
      const abz = z2 - z1;
      const acx = x3 - x1;
      const acy = y3 - y1;
      const acz = z3 - z1;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      areaMm2 += 0.5 * Math.hypot(nx, ny, nz);
    },
    finish: () => finishPart().metrics,
    finishPart,
  };
}

/**
 * Computes mesh metrics from vertex coordinates (usually millimeters in
 * STL/3MF exports), via the shared accumulator.
 */
export function computeMeshMetrics(
  positions: ArrayLike<number>,
  indices?: ArrayLike<number> | null,
): MeshMetrics {
  const count = indices ? indices.length : Math.floor(positions.length / 3);
  const accumulator = createMeshMetricsAccumulator();
  const coord = (vertexIdx: number, axis: number): number => {
    const value = positions[vertexIdx * 3 + axis];
    // Missing coordinates are invalid vertices, same as NaN.
    return typeof value === 'number' ? value : Number.NaN;
  };
  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = indices ? (indices[i] ?? 0) : i;
    const i1 = indices ? (indices[i + 1] ?? 0) : i + 1;
    const i2 = indices ? (indices[i + 2] ?? 0) : i + 2;
    accumulator.addTriangle(
      coord(i0, 0),
      coord(i0, 1),
      coord(i0, 2),
      coord(i1, 0),
      coord(i1, 1),
      coord(i1, 2),
      coord(i2, 0),
      coord(i2, 1),
      coord(i2, 2),
    );
  }
  return accumulator.finish();
}

export function estimatePrintMaterial(
  metrics: MeshMetrics,
  config: PrintEstimateConfig,
): PrintMaterialEstimate {
  if (!isFiniteMeshMetrics(metrics)) {
    throw new RangeError('Métricas da malha 3D inválidas.');
  }
  const wallCm = Math.max(0.08, Math.min(0.8, config.wallThicknessMm / 10));
  const supportsFactor =
    1 + Math.max(0, Math.min(80, config.supportsPct)) / 100;
  const shellCm3 = Math.min(metrics.volumeCm3, metrics.surfaceAreaCm2 * wallCm);

  if (config.technology === 'resin') {
    const bodyCm3 = config.hollowResin
      ? Math.max(shellCm3, metrics.volumeCm3 * 0.25)
      : metrics.volumeCm3;
    const ml = Math.max(0.1, Number((bodyCm3 * supportsFactor).toFixed(2)));
    return {
      technology: 'resin',
      unit: 'mL',
      amount: ml,
      packageSize: '1000',
      defaultName: 'Resina 3D',
      estimatedPrice: '140',
    };
  }

  const infillRatio = Math.max(0, Math.min(1, config.infillPct / 100));
  const interiorCm3 = Math.max(0, metrics.volumeCm3 - shellCm3);
  const effectiveCm3 = shellCm3 + interiorCm3 * infillRatio;
  const density = filamentDensity[config.technology];
  const grams = Math.max(
    0.1,
    Number((effectiveCm3 * density * supportsFactor).toFixed(2)),
  );
  const labels: Record<Exclude<PrintTechnology, 'resin'>, string> = {
    pla: 'Filamento PLA',
    petg: 'Filamento PETG',
    abs: 'Filamento ABS',
  };
  return {
    technology: config.technology,
    unit: 'g',
    amount: grams,
    packageSize: '1000',
    defaultName: labels[config.technology],
    estimatedPrice: '110',
  };
}
