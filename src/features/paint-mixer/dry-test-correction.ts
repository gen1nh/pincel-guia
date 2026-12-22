export type DryTestFeedback =
  'lighter' | 'darker' | 'vivid' | 'muted' | 'warmer' | 'cooler' | 'match';

type CorrectionPaint = { hex: string; drops: number };

function channels(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [0, 2, 4].map((index) =>
    Number.parseInt(value.slice(index, index + 2), 16),
  ) as [number, number, number];
}

function lightness(hex: string): number {
  const [r, g, b] = channels(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function saturation(hex: string): number {
  const [r, g, b] = channels(hex);
  const max = Math.max(r, g, b);
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
}

function warmth(hex: string): number {
  const [r, , b] = channels(hex);
  return r - b;
}

/**
 * One-drop correction for the guided dry test: the feedback says how
 * the dried sample missed the target, so the correction adds one drop
 * of the ingredient that pulls the mix the opposite way (dried darker
 * than the target -> one more drop of the lightest ingredient). It is
 * a bench starting point to re-test, never a verified recipe. Returns
 * the paint index to increment, or undefined when there is nothing to
 * correct (match, or a single paint whose proportion cannot change).
 */
export function dryTestCorrectionIndex(
  paints: readonly CorrectionPaint[],
  feedback: DryTestFeedback | undefined,
): number | undefined {
  if (!feedback || feedback === 'match' || paints.length < 2) {
    return undefined;
  }
  const score: Record<
    Exclude<DryTestFeedback, 'match'>,
    (hex: string) => number
  > = {
    // Dried lighter than the target: add the darkest ingredient.
    lighter: (hex) => -lightness(hex),
    // Dried darker: add the lightest ingredient.
    darker: lightness,
    // Dried too vivid: add the most muted ingredient.
    vivid: (hex) => -saturation(hex),
    // Dried too muted: add the most vivid ingredient.
    muted: saturation,
    // Dried too warm: add the coolest ingredient.
    warmer: (hex) => -warmth(hex),
    // Dried too cool: add the warmest ingredient.
    cooler: warmth,
  };
  const measure = score[feedback];
  let best = 0;
  for (let index = 1; index < paints.length; index += 1) {
    if (measure(paints[index]!.hex) > measure(paints[best]!.hex)) {
      best = index;
    }
  }
  return best;
}
