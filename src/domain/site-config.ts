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
  maxEstimatorBytes: 350 * 1024 * 1024,
  maxViewerBytes: 200 * 1024 * 1024,
} as const;
