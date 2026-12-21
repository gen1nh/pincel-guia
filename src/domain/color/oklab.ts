import { isHexColor } from './hex-color';

/**
 * Oklab perceptual coordinates shared by matching, physical
 * classification and feedback adjustment. Kept separate from match.ts
 * so finish.ts can use distances without an import cycle.
 * Distances are reported multiplied by 100 (roughly "delta E" scale):
 * ~2.5 is very close on screen, ~10 is visibly a different color.
 */
export type Oklab = readonly [number, number, number];

const srgbToLinear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const linearToSrgb = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055;

export function hexToOklab(hex: string): Oklab {
  if (!isHexColor(hex)) throw new RangeError('Invalid color');
  const [r, g, b] = [1, 3, 5].map((i) =>
    srgbToLinear(parseInt(hex.slice(i, i + 2), 16) / 255),
  ) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabDistance(x: Oklab, y: Oklab): number {
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) * 100;
}

/** Perceptual distance between two digital swatches (not a physical measurement). */
export function colorDistance(a: string, b: string): number {
  return oklabDistance(hexToOklab(a), hexToOklab(b));
}

export function oklabChroma(color: Oklab): number {
  return Math.hypot(color[1], color[2]);
}

/** Hue angle in degrees, 0..360. Meaningless for near-neutral colors. */
export function oklabHue(color: Oklab): number {
  const degrees = (Math.atan2(color[2], color[1]) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

/** Smallest signed hue difference a-b in degrees, -180..180. */
export function hueDifference(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180;
}

/**
 * Converts Oklab back to an sRGB hex, clamping out-of-gamut channels.
 * Clamping can shift hue for very saturated colors; callers that move
 * a color (feedback adjustment) keep steps small for that reason.
 */
export function oklabToHex(color: Oklab): string {
  const [L, a, b] = color;
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return (
    '#' +
    linear
      .map((v) => {
        const clamped = Math.min(1, Math.max(0, linearToSrgb(v)));
        return Math.round(clamped * 255)
          .toString(16)
          .padStart(2, '0');
      })
      .join('')
  );
}
