import type { BackgroundRemovalPipeline } from '@huggingface/transformers';

let segmenterPromise: Promise<BackgroundRemovalPipeline> | undefined;

async function getSegmenter(): Promise<BackgroundRemovalPipeline> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      const { env, pipeline } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      const pipe = await pipeline('background-removal', 'Xenova/modnet', {
        dtype: 'q8',
      });
      return pipe as unknown as BackgroundRemovalPipeline;
    })().catch((error) => {
      segmenterPromise = undefined;
      throw error;
    });
  }
  return segmenterPromise;
}

/**
 * Runs client-side background segmentation via Transformers.js (`Xenova/modnet`, Apache-2.0)
 * on demand and returns a transparent PNG File containing the isolated miniature/subject.
 */
export async function isolateMiniatureSubject(
  sourceUrl: string,
  fileName = 'isolated-miniature.png',
): Promise<File> {
  const segmenter = await getSegmenter();
  const result = await segmenter(sourceUrl);
  const image = Array.isArray(result) ? result[0] : result;
  if (!image) throw new Error('Segmentation returned no image.');

  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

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
  return new File([blob], fileName, { type: 'image/png' });
}
