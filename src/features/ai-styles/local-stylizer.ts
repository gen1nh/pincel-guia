import type { LocalStyleEffect } from '../../domain/ai-styles/style-presets';
import { imageDimensions } from '../../domain/color/image-dimensions';

const MAX_PIXELS = 24_000_000;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const PREVIEW_MAX_EDGE = 768;
const AI_MAX_EDGE = 512;

export function fitProportionalDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxEdge: number,
  minEdge = 64,
  step = 8,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(naturalWidth, naturalHeight));
  const width = Math.max(
    minEdge,
    Math.round((naturalWidth * scale) / step) * step,
  );
  const height = Math.max(
    minEdge,
    Math.round((naturalHeight * scale) / step) * step,
  );
  return { width, height };
}

export async function preparePhotoForStylize(file: File): Promise<{
  previewUrl: string;
  aiBase64: string;
  width: number;
  height: number;
}> {
  if (file.size === 0) {
    throw new RangeError('O arquivo selecionado está vazio.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new RangeError('Escolha uma foto com até 15 MB.');
  }
  const bytes = await file.arrayBuffer();
  const dimensions = imageDimensions(bytes);
  if (dimensions && dimensions.width * dimensions.height > MAX_PIXELS) {
    throw new RangeError(
      'Use uma imagem com até 24 megapixels.',
    );
  }
  const blobUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () =>
        reject(
          new RangeError(
            'Não foi possível abrir esta imagem. Use PNG, JPEG ou WebP.',
          ),
        );
      img.src = blobUrl;
    });

    if (
      !img.naturalWidth ||
      !img.naturalHeight ||
      img.naturalWidth * img.naturalHeight > MAX_PIXELS
    ) {
      throw new RangeError(
        'Use uma imagem PNG, JPEG ou WebP com até 24 megapixels.',
      );
    }

    const { width, height } = fitProportionalDimensions(
      img.naturalWidth,
      img.naturalHeight,
      PREVIEW_MAX_EDGE,
    );

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, width, height);

    const previewUrl = canvas.toDataURL('image/png');

    const { width: aiW, height: aiH } = fitProportionalDimensions(
      img.naturalWidth,
      img.naturalHeight,
      AI_MAX_EDGE,
    );
    const aiCanvas = document.createElement('canvas');
    aiCanvas.width = aiW;
    aiCanvas.height = aiH;
    const aiCtx = aiCanvas.getContext('2d');
    if (!aiCtx) throw new Error('Canvas unavailable');
    aiCtx.drawImage(img, 0, 0, aiW, aiH);

    const jpegUrl = aiCanvas.toDataURL('image/jpeg', 0.9);
    const aiBase64 = jpegUrl.split(',')[1] ?? '';

    return { previewUrl, aiBase64, width, height };
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

function clampByte(n: number) {
  return n < 0 ? 0 : n > 255 ? 255 : Math.round(n);
}

/**
 * Generates a fast local style study preview (zero API/network required)
 * using stepped quantization, color grading, and Sobel ink edge outlines.
 */
export async function renderLocalStyleStudy(
  sourceDataUrl: string,
  effect: LocalStyleEffect,
): Promise<string> {
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Image load error'));
    img.src = sourceDataUrl;
  });

  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  const imgData = ctx.getImageData(0, 0, w, h);
  const src = new Uint8ClampedArray(imgData.data);
  const dst = imgData.data;

  // Luminance buffer for optional ink outline detection
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    luma[i] = 0.299 * src[o]! + 0.587 * src[o + 1]! + 0.114 * src[o + 2]!;
  }

  const step = 255 / Math.max(2, effect.bands - 1);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = y * w + x;
      const o = idx * 4;
      let r = src[o]!;
      let g = src[o + 1]!;
      let b = src[o + 2]!;

      // Brightness & contrast
      r = (r * effect.brightness - 128) * effect.contrast + 128;
      g = (g * effect.brightness - 128) * effect.contrast + 128;
      b = (b * effect.brightness - 128) * effect.contrast + 128;

      // Temperature bias
      if (effect.warmth !== 0) {
        r += effect.warmth * 36;
        g += effect.warmth * 10;
        b -= effect.warmth * 36;
      }

      // Saturation adjustment
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;
      r = gray + (r - gray) * effect.saturation;
      g = gray + (g - gray) * effect.saturation;
      b = gray + (b - gray) * effect.saturation;

      // Stepped color posterization
      if (effect.bands < 12) {
        r = Math.round(clampByte(r) / step) * step;
        g = Math.round(clampByte(g) / step) * step;
        b = Math.round(clampByte(b) / step) * step;
      }

      // Sobel ink edge pass
      if (effect.inkStrength > 0 && x > 0 && y > 0 && x < w - 1 && y < h - 1) {
        const gx =
          -luma[(y - 1) * w + (x - 1)]! +
          luma[(y - 1) * w + (x + 1)]! -
          2 * luma[y * w + (x - 1)]! +
          2 * luma[y * w + (x + 1)]! -
          luma[(y + 1) * w + (x - 1)]! +
          luma[(y + 1) * w + (x + 1)]!;
        const gy =
          -luma[(y - 1) * w + (x - 1)]! -
          2 * luma[(y - 1) * w + x]! -
          luma[(y - 1) * w + (x + 1)]! +
          luma[(y + 1) * w + (x - 1)]! +
          2 * luma[(y + 1) * w + x]! +
          luma[(y + 1) * w + (x + 1)]!;
        const mag = Math.hypot(gx, gy);
        if (mag > 125) {
          const ink = Math.min(1, ((mag - 125) / 160) * effect.inkStrength);
          r = r * (1 - ink) + 22 * ink;
          g = g * (1 - ink) + 22 * ink;
          b = b * (1 - ink) + 26 * ink;
        }
      }

      dst[o] = clampByte(r);
      dst[o + 1] = clampByte(g);
      dst[o + 2] = clampByte(b);
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}
