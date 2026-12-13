import type { BackgroundRemovalPipeline } from '@huggingface/transformers';

type DisposablePipeline = BackgroundRemovalPipeline & {
  dispose?: () => Promise<void> | void;
};

let segmenterPromise: Promise<DisposablePipeline> | undefined;
let idleDisposeTimer: ReturnType<typeof setTimeout> | undefined;
const IDLE_DISPOSE_MS = 45_000;

export type BackgroundIsolationOptions = {
  fileName?: string;
  onProgress?: (info: {
    phase: 'downloading' | 'processing';
    pct?: number;
  }) => void;
};

async function supportsWebGpu(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const gpu = (
    navigator as Navigator & {
      gpu?: { requestAdapter?: () => Promise<unknown | null> };
    }
  ).gpu;
  if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
  try {
    return Boolean(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

function scheduleIdleDispose() {
  if (idleDisposeTimer !== undefined) {
    globalThis.clearTimeout(idleDisposeTimer);
  }
  idleDisposeTimer = globalThis.setTimeout(() => {
    void releaseBackgroundModel();
  }, IDLE_DISPOSE_MS);
}

export async function releaseBackgroundModel(): Promise<void> {
  if (idleDisposeTimer !== undefined) {
    globalThis.clearTimeout(idleDisposeTimer);
    idleDisposeTimer = undefined;
  }
  const current = segmenterPromise;
  segmenterPromise = undefined;
  if (!current) return;
  try {
    const pipe = await current;
    await pipe.dispose?.();
  } catch {
    // Ignore disposal errors on partially loaded pipelines.
  }
}

async function getSegmenter(
  onProgress?: BackgroundIsolationOptions['onProgress'],
): Promise<DisposablePipeline> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { env, pipeline } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      const progress_callback = (ev: { status?: string; progress?: number }) => {
        if (!onProgress) return;
        const pct =
          typeof ev.progress === 'number' && Number.isFinite(ev.progress)
            ? Math.min(100, Math.max(0, Math.round(ev.progress)))
            : undefined;
        onProgress({ phase: 'downloading', pct });
      };
      const useGpu = await supportsWebGpu();
      const loadWithDevice = (device?: 'webgpu') =>
        pipeline('background-removal', 'Xenova/modnet', {
          dtype: 'q8',
          ...(device ? { device } : {}),
          progress_callback,
        });

      try {
        if (useGpu) {
          return (await loadWithDevice('webgpu')) as unknown as DisposablePipeline;
        }
      } catch {
        // Fallback cleanly to WASM CPU when WebGPU fails on mobile drivers.
      }
      return (await loadWithDevice()) as unknown as DisposablePipeline;
    })().catch((error) => {
      segmenterPromise = undefined;
      throw error;
    });
  }
  return segmenterPromise;
}

/**
 * Runs client-side background segmentation via Transformers.js (`Xenova/modnet`, Apache-2.0)
 * on demand, attempting WebGPU with CPU WASM fallback, reporting download progress,
 * and releasing ONNX memory when idle.
 */
export async function isolateMiniatureSubject(
  sourceUrl: string,
  fileNameOrOptions: string | BackgroundIsolationOptions = 'isolated-miniature.png',
): Promise<File> {
  const options: BackgroundIsolationOptions =
    typeof fileNameOrOptions === 'string'
      ? { fileName: fileNameOrOptions }
      : fileNameOrOptions;
  const fileName = options.fileName ?? 'isolated-miniature.png';
  const onProgress = options.onProgress;

  onProgress?.({ phase: 'downloading', pct: 0 });
  const segmenter = await getSegmenter(onProgress);
  onProgress?.({ phase: 'processing' });
  const result = await segmenter(sourceUrl);
  const image = Array.isArray(result) ? result[0] : result;
  if (!image) throw new Error('Segmentation returned no image.');

  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  try {
    const rgba =
      image.channels === 4
        ? new Uint8ClampedArray(image.data)
        : (() => {
            const out = new Uint8ClampedArray(image.width * image.height * 4);
            for (let i = 0; i < image.width * image.height; i++) {
              const src = i * image.channels;
              out[i * 4] = image.data[src] ?? 0;
              out[i * 4 + 1] = image.data[src + 1] ?? 0;
              out[i * 4 + 2] = image.data[src + 2] ?? 0;
              out[i * 4 + 3] = 255;
            }
            return out;
          })();

    const imageData = new ImageData(rgba, image.width, image.height);
    ctx.putImageData(imageData, 0, 0);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode PNG.'))),
        'image/png',
      ),
    );
    scheduleIdleDispose();
    return new File([blob], fileName, { type: 'image/png' });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
