/**
 * Dominant colors from RGBA pixel data.
 *
 * Honesty rules: no saturation boost (a vivid detail never outranks
 * its real area), bin averages are computed in linear RGB, share is
 * the fraction of visible (alpha-weighted) pixels, and `role` is a
 * share-based guess — not segmentation. A fully transparent image
 * returns an empty palette so callers can show an empty state
 * instead of inventing a grey target.
 */
export type DominantColorRole =
  'likely-background' | 'dominant' | 'secondary' | 'accent';

export type DominantColor = {
  hex: string;
  /** Fraction of visible pixels in this color bin, 0..1. Shares of
   * the returned colors sum to at most 1 (less when `limit` cuts
   * off smaller bins). */
  share: number;
  role: DominantColorRole;
};

type ColorBin = {
  weight: number;
  r: number;
  g: number;
  b: number;
};

type Candidate = {
  r: number;
  g: number;
  b: number;
  hex: string;
  share: number;
};

const srgbToLinear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const linearToSrgb = (v: number) =>
  v <= 0.0031308 ? 12.92 * v : 1.055 * Math.max(v, 0) ** (1 / 2.4) - 0.055;

function redmeanDistance(a: Candidate, b: Candidate): number {
  const rMean = (a.r + b.r) * 0.5;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr +
      4 * dg * dg +
      (2 + (255 - rMean) / 256) * db * db,
  );
}

function roleFor(share: number, rank: number): DominantColorRole {
  if (rank === 0 && share >= 0.4) return 'likely-background';
  if (rank === 0) return 'dominant';
  if (share >= 0.12) return 'secondary';
  return 'accent';
}

/**
 * Up to `limit` perceptually distinct dominant colors with their
 * pixel share and probable role, ordered by share.
 */
export function dominantColorDetails(
  data: Uint8ClampedArray,
  limit = 8,
): DominantColor[] {
  const cap = Math.max(0, Math.trunc(limit) || 0);
  if (!cap) return [];
  const bins = new Map<number, ColorBin>();
  let totalWeight = 0;
  const stride = Math.max(1, Math.ceil(data.length / 4 / 120000)) * 4;
  for (let i = 0; i + 3 < data.length; i += stride) {
    const alpha = data[i + 3]! / 255;
    if (alpha < 0.05) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) ?? { weight: 0, r: 0, g: 0, b: 0 };
    bin.weight += alpha;
    bin.r += srgbToLinear(r / 255) * alpha;
    bin.g += srgbToLinear(g / 255) * alpha;
    bin.b += srgbToLinear(b / 255) * alpha;
    bins.set(key, bin);
    totalWeight += alpha;
  }
  if (!totalWeight) return [];

  const candidates: Candidate[] = [...bins.values()]
    .map((bin) => {
      const channels = [bin.r, bin.g, bin.b].map((sum) =>
        Math.round(255 * linearToSrgb(sum / bin.weight)),
      ) as [number, number, number];
      return {
        r: channels[0],
        g: channels[1],
        b: channels[2],
        hex:
          '#' +
          channels.map((value) => value.toString(16).padStart(2, '0')).join(''),
        share: bin.weight / totalWeight,
      };
    })
    .sort((a, b) => b.share - a.share);

  // Distinctness passes only decide which bins get a slot; ordering
  // and share always reflect real area, never a saturation boost.
  const picked: Candidate[] = [];
  for (const minDistance of [92, 54, 24, 0]) {
    for (const candidate of candidates) {
      if (picked.length >= cap) break;
      if (picked.includes(candidate)) continue;
      if (
        picked.every(
          (existing) => redmeanDistance(existing, candidate) >= minDistance,
        )
      ) {
        picked.push(candidate);
      }
    }
    if (picked.length >= cap) break;
  }

  return picked
    .sort((a, b) => b.share - a.share)
    .map((candidate, rank) => ({
      hex: candidate.hex,
      share: candidate.share,
      role: roleFor(candidate.share, rank),
    }));
}

/** Hex-only view kept for current consumers. */
export function dominantColors(data: Uint8ClampedArray, limit = 8): string[] {
  return dominantColorDetails(data, limit).map((entry) => entry.hex);
}
