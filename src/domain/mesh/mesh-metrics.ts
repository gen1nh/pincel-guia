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
 * Computes closed-mesh volume (signed tetrahedron sum), surface area, and bounding box
 * from vertex coordinates (usually millimeters in STL/3MF exports).
 * Rejects geometries with non-finite (`NaN` / `Infinity`) vertices.
 */
export function computeMeshMetrics(
  positions: ArrayLike<number>,
  indices?: ArrayLike<number> | null,
): MeshMetrics {
  const count = indices ? indices.length : Math.floor(positions.length / 3);
  let signedVolumeMm3 = 0;
  let areaMm2 = 0;

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  const getVertex = (vertexIdx: number): [number, number, number] => {
    const o = vertexIdx * 3;
    const x = positions[o];
    const y = positions[o + 1];
    const z = positions[o + 2];
    if (
      typeof x !== 'number' ||
      typeof y !== 'number' ||
      typeof z !== 'number' ||
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(z)
    ) {
      throw new RangeError('Malha 3D contém vértices inválidos (NaN ou infinito).');
    }
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (z < minZ) minZ = z;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
    if (z > maxZ) maxZ = z;
    return [x, y, z];
  };

  for (let i = 0; i + 2 < count; i += 3) {
    const i0 = indices ? (indices[i] ?? 0) : i;
    const i1 = indices ? (indices[i + 1] ?? 0) : i + 1;
    const i2 = indices ? (indices[i + 2] ?? 0) : i + 2;

    const [x1, y1, z1] = getVertex(i0);
    const [x2, y2, z2] = getVertex(i1);
    const [x3, y3, z3] = getVertex(i2);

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
  }

  const validBox = Number.isFinite(minX) && count >= 3;
  const volumeCm3 = Math.max(0, Math.abs(signedVolumeMm3) / 1000);
  const surfaceAreaCm2 = Math.max(0, areaMm2 / 100);
  if (!Number.isFinite(volumeCm3) || !Number.isFinite(surfaceAreaCm2)) {
    throw new RangeError('Malha 3D gerou dimensões numéricas inválidas.');
  }
  return {
    triangleCount: Math.floor(count / 3),
    volumeCm3,
    surfaceAreaCm2,
    widthMm: validBox ? Math.max(0, maxX - minX) : 0,
    depthMm: validBox ? Math.max(0, maxY - minY) : 0,
    heightMm: validBox ? Math.max(0, maxZ - minZ) : 0,
  };
}

export function estimatePrintMaterial(
  metrics: MeshMetrics,
  config: PrintEstimateConfig,
): PrintMaterialEstimate {
  if (!isFiniteMeshMetrics(metrics)) {
    throw new RangeError('Métricas da malha 3D inválidas.');
  }
  const wallCm = Math.max(0.08, Math.min(0.8, config.wallThicknessMm / 10));
  const supportsFactor = 1 + Math.max(0, Math.min(80, config.supportsPct)) / 100;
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
