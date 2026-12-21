import { imageDimensions } from '../../domain/color/image-dimensions';

export const maxImageBytes = 20 * 1024 * 1024;
export const maxImagePixels = 24_000_000;

export type ImageDecodeErrorCode =
  'too-large' | 'too-many-pixels' | 'heic-unsupported' | 'decode-failed';

export class ImageDecodeError extends Error {
  readonly code: ImageDecodeErrorCode;

  constructor(code: ImageDecodeErrorCode, message: string) {
    super(message);
    this.name = 'ImageDecodeError';
    this.code = code;
  }
}

export function isHeicFile(file: Pick<File, 'name' | 'type'>): boolean {
  return (
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

/**
 * Decode any image the browser can decode (the file inputs accept
 * `image/*`), honoring EXIF orientation via `imageOrientation:
 * 'from-image'` with a plain-decode fallback for engines that reject
 * the option. Known PNG/JPEG/WebP dimensions are checked before
 * decoding; every other format is size-checked after decoding.
 * Failures carry a typed code so the UI can explain HEIC-on-this-
 * browser specifically instead of a generic format error.
 */
export async function decodeImageBitmap(file: File): Promise<ImageBitmap> {
  if (file.size > maxImageBytes) {
    throw new ImageDecodeError('too-large', 'Image larger than 20 MB');
  }
  const dimensions = imageDimensions(await file.arrayBuffer());
  if (
    dimensions &&
    dimensions.width > 0 &&
    dimensions.height > 0 &&
    dimensions.width * dimensions.height > maxImagePixels
  ) {
    throw new ImageDecodeError(
      'too-many-pixels',
      'Image exceeds 24 megapixels',
    );
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image',
    });
  } catch {
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new ImageDecodeError(
        isHeicFile(file) ? 'heic-unsupported' : 'decode-failed',
        isHeicFile(file)
          ? 'HEIC image could not be decoded by this browser'
          : 'Image could not be decoded by this browser',
      );
    }
  }
  if (bitmap.width * bitmap.height > maxImagePixels) {
    bitmap.close();
    throw new ImageDecodeError(
      'too-many-pixels',
      'Image exceeds 24 megapixels',
    );
  }
  return bitmap;
}

export function pointerCanvasCoords(
  clientX: number,
  clientY: number,
  el: HTMLCanvasElement,
): { x: number; y: number } | null {
  const bounds = el.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return null;
  return {
    x: Math.max(
      0,
      Math.min(
        el.width - 1,
        Math.floor(((clientX - bounds.left) * el.width) / bounds.width),
      ),
    ),
    y: Math.max(
      0,
      Math.min(
        el.height - 1,
        Math.floor(((clientY - bounds.top) * el.height) / bounds.height),
      ),
    ),
  };
}

export type SampleMode = 'area' | 'point';

export type CanvasSample = {
  hex: string | null;
  transparent: boolean;
  /** Opaque pixels that contributed to the sample. */
  sampleCount: number;
};

function channelHex(values: number[]): string {
  return (
    '#' +
    values
      .map((value) =>
        Math.max(0, Math.min(255, Math.round(value)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

/** Trimmed mean: drops the extremes so one hot/dead pixel cannot win. */
function robustMean(values: number[]): number {
  if (values.length <= 2) {
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }
  const sorted = [...values].sort((a, b) => a - b).slice(1, -1);
  return sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
}

/**
 * Sample a color from the canvas. The default `area` mode averages
 * the 3×3 neighborhood robustly (JPEG noise and single-pixel
 * highlights should not become the target); `point` reads the exact
 * pixel. Semi-transparent pixels (alpha < 128) never contribute, and
 * a fully transparent sample reports `hex: null` instead of a
 * fabricated gray.
 */
export function readCanvasSample(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  column: number,
  row: number,
  mode: SampleMode = 'area',
): CanvasSample {
  const x = Math.max(0, Math.min(canvas.width - 1, Math.round(column)));
  const y = Math.max(0, Math.min(canvas.height - 1, Math.round(row)));
  if (mode === 'point') {
    const pixel = ctx.getImageData(x, y, 1, 1).data;
    if (!pixel || pixel[3]! < 128) {
      return { hex: null, transparent: true, sampleCount: 0 };
    }
    return {
      hex: channelHex([pixel[0]!, pixel[1]!, pixel[2]!]),
      transparent: false,
      sampleCount: 1,
    };
  }
  const sx = Math.max(0, x - 1);
  const sy = Math.max(0, y - 1);
  const ex = Math.min(canvas.width - 1, x + 1);
  const ey = Math.min(canvas.height - 1, y + 1);
  const patch = ctx.getImageData(sx, sy, ex - sx + 1, ey - sy + 1).data;
  const channels: [number[], number[], number[]] = [[], [], []];
  for (let i = 0; i + 3 < patch.length; i += 4) {
    if (patch[i + 3]! < 128) continue;
    channels[0].push(patch[i]!);
    channels[1].push(patch[i + 1]!);
    channels[2].push(patch[i + 2]!);
  }
  const sampleCount = channels[0].length;
  if (!sampleCount) {
    return { hex: null, transparent: true, sampleCount: 0 };
  }
  return {
    hex: channelHex(channels.map(robustMean)),
    transparent: false,
    sampleCount,
  };
}

/** Backward-compatible wrapper; prefer readCanvasSample. */
export function readCanvasHex(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  column: number,
  row: number,
  smooth = false,
): { hex: string | null; transparent: boolean } {
  const sample = readCanvasSample(
    ctx,
    canvas,
    column,
    row,
    smooth ? 'area' : 'point',
  );
  return { hex: sample.hex, transparent: sample.transparent };
}

/** Draw the pixel loupe centered on (x, y) of the source canvas. */
export function drawCanvasLoupe(
  loupe: HTMLCanvasElement,
  source: HTMLCanvasElement,
  x: number,
  y: number,
  span = 13,
) {
  const ctx = loupe.getContext('2d');
  if (!ctx) return;
  const half = Math.floor(span / 2);
  ctx.clearRect(0, 0, loupe.width, loupe.height);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0b0b0c';
  ctx.fillRect(0, 0, loupe.width, loupe.height);
  const sx = Math.max(0, Math.min(source.width - 1, x - half));
  const sy = Math.max(0, Math.min(source.height - 1, y - half));
  const sw = Math.min(span, source.width - sx);
  const sh = Math.min(span, source.height - sy);
  const offsetX = sx - (x - half);
  const offsetY = sy - (y - half);
  const cell = loupe.width / span;
  ctx.drawImage(
    source,
    sx,
    sy,
    sw,
    sh,
    offsetX * cell,
    offsetY * cell,
    sw * cell,
    sh * cell,
  );
}
