type ColorBin = {
  count: number;
  r: number;
  g: number;
  b: number;
};

type Candidate = {
  r: number;
  g: number;
  b: number;
  hex: string;
  weight: number;
};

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

/**
 * Extracts up to `limit` perceptually distinct dominant colors from RGBA pixel data.
 */
export function dominantColors(
  data: Uint8ClampedArray,
  limit = 8,
): string[] {
  const bins = new Map<number, ColorBin>();
  const stride = Math.max(1, Math.ceil(data.length / 4 / 120000)) * 4;
  for (let i = 0; i + 3 < data.length; i += stride) {
    if (data[i + 3]! < 128) continue;
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bin.count++;
    bin.r += r;
    bin.g += g;
    bin.b += b;
    bins.set(key, bin);
  }

  const candidates: Candidate[] = [...bins.values()]
    .map((bin) => {
      const r = Math.round(bin.r / bin.count);
      const g = Math.round(bin.g / bin.count);
      const b = Math.round(bin.b / bin.count);
      const saturation = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      return {
        r,
        g,
        b,
        hex:
          '#' +
          [r, g, b]
            .map((value) => value.toString(16).padStart(2, '0'))
            .join(''),
        // Boost saturated subject details so uniform backdrops do not fill every slot.
        weight: bin.count * (1 + saturation * 1.8),
      };
    })
    .sort((a, b) => b.weight - a.weight);

  const picked: Candidate[] = [];
  for (const minDistance of [92, 54, 24]) {
    for (const candidate of candidates) {
      if (picked.length >= limit) break;
      if (picked.includes(candidate)) continue;
      if (
        picked.every(
          (existing) => redmeanDistance(existing, candidate) >= minDistance,
        )
      ) {
        picked.push(candidate);
      }
    }
    if (picked.length >= limit) break;
  }

  return picked.map((entry) => entry.hex);
}
