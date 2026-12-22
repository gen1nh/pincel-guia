export const SITE_NAME = 'Pincel Guia';
export const DEFAULT_PUBLIC_ORIGIN = 'https://pincel-guia.vercel.app';
export const PUBLIC_HOST = 'pincel-guia.vercel.app';

export const DEFAULT_AI_WORKER_URL =
  'https://pincel-guia-ai-style.resin-cam-worker.workers.dev';

export const RECIPE_LIMITS = {
  maxDrops: 10000,
  maxPaints: 100,
} as const;

export const IMAGE_LIMITS = {
  maxBytes: 35 * 1024 * 1024,
  maxMegapixels: 32_000_000,
  ocrMaxBytes: 16 * 1024 * 1024,
  ocrMaxMegapixels: 20_000_000,
} as const;

export const MESH_LIMITS = {
  maxEstimatorBytes: 160 * 1024 * 1024,
  maxViewerBytes: 64 * 1024 * 1024,
  maxTriangles: 3_500_000,
  /**
   * Viewer ceiling (Etapa 4): catalog models top out near 100k triangles;
   * past this, outline double-draw + brush overlay + raycast would jank
   * or freeze a phone, so the viewer refuses with a clear warning.
   */
  maxViewerTriangles: 1_500_000,
  max3mfExpandedBytes: 180 * 1024 * 1024,
  parseTimeoutMs: 30_000,
} as const;
