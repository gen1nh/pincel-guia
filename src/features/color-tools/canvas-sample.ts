import { imageDimensions } from '../../domain/color/image-dimensions';

export async function decodeImageBitmap(file: File): Promise<ImageBitmap> {
  if (file.size > 20 * 1024 * 1024) {
    throw new Error('Imagem maior que 20 MB');
  }
  const dimensions = imageDimensions(await file.arrayBuffer());
  if (!dimensions || !dimensions.width || !dimensions.height) {
    throw new Error('Formato de imagem inválido');
  }
  if (dimensions.width * dimensions.height > 24_000_000) {
    throw new Error(
      'A imagem excede 24 megapixels. Reduza suas dimensões e tente novamente.',
    );
  }
  return createImageBitmap(file);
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

export function readCanvasHex(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  column: number,
  row: number,
  smooth = false,
): { hex: string | null; transparent: boolean } {
  if (!smooth) {
    const p = ctx.getImageData(column, row, 1, 1).data;
    if (!p || p[3] === 0) return { hex: null, transparent: true };
    const hex =
      '#' +
      Array.from(p.slice(0, 3))
        .map((v) => v.toString(16).padStart(2, '0'))
        .join('');
    return { hex, transparent: false };
  }

  const sx = Math.max(0, column - 1);
  const sy = Math.max(0, row - 1);
  const ex = Math.min(canvas.width - 1, column + 1);
  const ey = Math.min(canvas.height - 1, row + 1);
  const patch = ctx.getImageData(sx, sy, ex - sx + 1, ey - sy + 1).data;
  let count = 0;
  let r = 0;
  let g = 0;
  let b = 0;
  for (let i = 0; i + 3 < patch.length; i += 4) {
    if (patch[i + 3]! < 128) continue;
    count++;
    r += patch[i]!;
    g += patch[i + 1]!;
    b += patch[i + 2]!;
  }
  if (!count) return { hex: null, transparent: true };
  const hex =
    '#' +
    [r, g, b]
      .map((channel) =>
        Math.round(channel / count)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  return { hex, transparent: false };
}
