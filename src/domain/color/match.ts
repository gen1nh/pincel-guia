import { paintId, type CatalogPaint } from './catalog';
import {
  classifyPaintPhysical,
  mixRiskForPaints,
  type PaintFinish,
  type PaintMixRisk,
  type PaintPhysicalProfile,
} from './finish';
import {
  colorDistance,
  hexToOklab,
  hueDifference,
  oklabChroma,
  oklabDistance,
  oklabHue,
  oklabToHex,
  type Oklab,
} from './oklab';
import { referenceColors } from './reference-colors';
import { mixPigments } from './spectral-mix';

export { colorDistance };

/**
 * How much a simulated recipe deserves trust as a starting point for
 * a physical test. Derived from digital distance only — never a
 * physical accuracy claim: 'good' <= 4, 'approximation' <= 10,
 * 'far' above that (Oklab distance x100).
 */
export type MixConfidence = 'good' | 'approximation' | 'far';

export function confidenceForDistance(distance: number): MixConfidence {
  if (distance <= 4) return 'good';
  if (distance <= 10) return 'approximation';
  return 'far';
}

/** Language-neutral closeness bucket; UI localizes the label. */
export type ClosenessKey = 'very-close' | 'close' | 'approximation' | 'far';

export function closenessKey(delta: number): ClosenessKey {
  if (delta <= 2.5) return 'very-close';
  if (delta <= 6) return 'close';
  if (delta <= 10) return 'approximation';
  return 'far';
}

/**
 * Legacy Portuguese label kept for current consumers. It describes
 * digital closeness only and never promises an exact recipe; new UI
 * should localize closenessKey instead.
 */
export function closenessLabel(delta: number, hintMix = false): string {
  switch (closenessKey(delta)) {
    case 'very-close':
      return 'Muito próxima';
    case 'close':
      return 'Boa aproximação';
    case 'approximation':
      return hintMix ? 'Aproximação · veja mistura' : 'Aproximação';
    case 'far':
      return hintMix ? 'Longe do alvo · veja mistura' : 'Longe do alvo';
  }
}

/**
 * Direction of the digital error of `actual` relative to `target`,
 * so the UI can say "result tends lighter / more muted / cooler"
 * instead of only showing a number. Numeric deltas are Oklab x100.
 */
export type ColorErrorDirection = {
  lightness: 'lighter' | 'darker' | 'similar';
  chroma: 'more-vivid' | 'more-muted' | 'similar';
  hue: 'hue-shift' | 'similar';
  warmth: 'warmer' | 'cooler' | 'similar';
  deltaLightness: number;
  deltaChroma: number;
  hueShiftDegrees: number;
};

export function colorErrorDirection(
  target: string,
  actual: string,
): ColorErrorDirection {
  return errorDirectionFromLabs(hexToOklab(target), hexToOklab(actual));
}

function errorDirectionFromLabs(t: Oklab, a: Oklab): ColorErrorDirection {
  const deltaLightness = (a[0] - t[0]) * 100;
  const deltaChroma = (oklabChroma(a) - oklabChroma(t)) * 100;
  const hueShiftDegrees =
    oklabChroma(t) > 0.03 && oklabChroma(a) > 0.03
      ? hueDifference(oklabHue(a), oklabHue(t))
      : 0;
  // Warm direction in Oklab (a,b) space points toward orange-yellow.
  const warmthDelta = ((a[1] - t[1]) * 0.5 + (a[2] - t[2]) * 0.866) * 100;
  return {
    lightness:
      deltaLightness > 1.5
        ? 'lighter'
        : deltaLightness < -1.5
          ? 'darker'
          : 'similar',
    chroma:
      deltaChroma > 1.5
        ? 'more-vivid'
        : deltaChroma < -1.5
          ? 'more-muted'
          : 'similar',
    hue: Math.abs(hueShiftDegrees) > 8 ? 'hue-shift' : 'similar',
    warmth:
      warmthDelta > 1.5 ? 'warmer' : warmthDelta < -1.5 ? 'cooler' : 'similar',
    deltaLightness,
    deltaChroma,
    hueShiftDegrees,
  };
}

export type MixIngredient = { paint: CatalogPaint; drops: number };

export type MixRecipeResult = {
  ingredients: MixIngredient[];
  hex: string;
  /** Digital Oklab distance to the target (x100). */
  distance: number;
  /**
   * Ranking score: distance plus small penalties for more paints,
   * more total drops and caution ingredients. Lower is better; the
   * list is ordered by score, not raw distance.
   */
  score: number;
  confidence: MixConfidence;
  /** False when even the best recipe stays far from the target. */
  reachable: boolean;
  errorDirection: ColorErrorDirection;
  totalDrops: number;
  physicalRisk: PaintMixRisk;
};

export type MixAssessment = {
  distance: number;
  score: number;
  confidence: MixConfidence;
  reachable: boolean;
  errorDirection: ColorErrorDirection;
  physicalRisk: PaintMixRisk;
};

/** Assesses any simulated result hex against a target. */
export function assessMix(
  target: string,
  hex: string,
  ingredients?: readonly MixIngredient[],
): MixAssessment {
  const distance = colorDistance(target, hex);
  const physicalRisk = ingredients
    ? mixRiskForPaints(ingredients.map((item) => item.paint))
    : 'unknown';
  const cautionCount = ingredients
    ? ingredients.filter(
        (item) => classifyPaintPhysical(item.paint).mixable === 'caution',
      ).length
    : 0;
  const score =
    distance +
    (ingredients ? 0.35 * Math.max(0, ingredients.length - 2) : 0) +
    cautionCount * 0.7 +
    (physicalRisk === 'high' ? 5 : 0);
  return {
    distance,
    score,
    confidence: confidenceForDistance(distance),
    reachable: distance <= 10,
    errorDirection: colorErrorDirection(target, hex),
    physicalRisk,
  };
}

export type PaintMatch = {
  paint: CatalogPaint;
  distance: number;
  finish: PaintFinish;
  physical: PaintPhysicalProfile;
  confidence: MixConfidence;
};

const oklabCache = new WeakMap<CatalogPaint, { hex: string; color: Oklab }>();

function paintOklab(paint: CatalogPaint): Oklab {
  let entry = oklabCache.get(paint);
  if (!entry || entry.hex !== paint.hex) {
    entry = { hex: paint.hex, color: hexToOklab(paint.hex) };
    oklabCache.set(paint, entry);
  }
  return entry.color;
}

/**
 * Direct nearest-paint match. Every paint may appear here — including
 * metallic, wash, spray or varnish — because "which product is this
 * color" is a legitimate question; each result carries its finish,
 * physical profile and distance so the UI can label it honestly.
 * Only the mixing solver restricts ingredients.
 */
export function matchPaints(
  target: string,
  paints: readonly CatalogPaint[],
  limit = 12,
): PaintMatch[] {
  const targetLab = hexToOklab(target);
  const cap = Math.max(0, Math.trunc(limit) || 0);
  if (!cap || !paints.length) return [];
  const distances = paints.map((paint) =>
    oklabDistance(targetLab, paintOklab(paint)),
  );
  const order = paints
    .map((_, index) => index)
    .sort(
      (a, b) =>
        distances[a]! - distances[b]! ||
        (paintId(paints[a]!) < paintId(paints[b]!) ? -1 : 1),
    )
    .slice(0, cap);
  const ranked = order.map((index) => ({
    paint: paints[index]!,
    distance: distances[index]!,
  }));
  return ranked.map(({ paint, distance }) => {
    const physical = classifyPaintPhysical(paint);
    return {
      paint,
      distance,
      finish: physical.finish,
      physical,
      confidence: confidenceForDistance(distance),
    };
  });
}

type Entry = {
  paint: CatalogPaint;
  id: string;
  lab: Oklab;
  chroma: number;
  physical: PaintPhysicalProfile;
  distance: number;
};

/**
 * Mixable paints only (never thinner/varnish/cleaner/medium/spray/
 * primer/wash/contrast/metallic/fluorescent/transparent), deduplicated
 * by color + physical kind so catalog duplicates cannot crowd the
 * candidate pool. Among duplicates the ordinary ('yes') paint wins,
 * then the smallest stable id, deterministically.
 */
function mixableEntries(
  targetLab: Oklab,
  paints: readonly CatalogPaint[],
): Entry[] {
  const byColor = new Map<string, Entry>();
  const seenIds = new Set<string>();
  for (const paint of paints) {
    const physical = classifyPaintPhysical(paint);
    if (physical.mixable === 'no') continue;
    const id = paintId(paint);
    if (seenIds.has(id)) continue;
    seenIds.add(id);
    const lab = paintOklab(paint);
    const entry: Entry = {
      paint,
      id,
      lab,
      chroma: oklabChroma(lab),
      physical,
      distance: oklabDistance(targetLab, lab),
    };
    const key = `${paint.hex.toLowerCase()}|${physical.useKind}`;
    const prev = byColor.get(key);
    if (
      !prev ||
      (prev.physical.mixable === 'caution' && physical.mixable === 'yes') ||
      (prev.physical.mixable === physical.mixable && id < prev.id)
    ) {
      byColor.set(key, entry);
    }
  }
  return [...byColor.values()].sort(
    (a, b) => a.distance - b.distance || (a.id < b.id ? -1 : 1),
  );
}

/**
 * Diverse candidate pool for mixing: nearest paints plus the ones a
 * nearest-only cut would lose — complements (to desaturate or correct
 * hue), very light and very dark paints, neutrals, vivid anchors and
 * the nearest paint to each reference color.
 */
function diverseEntries(
  entries: Entry[],
  targetLab: Oklab,
  limit: number,
): Entry[] {
  if (entries.length <= limit) return entries;
  const picked: Entry[] = [];
  const seen = new Set<string>();
  const add = (entry: Entry | undefined) => {
    if (!entry || picked.length >= limit) return;
    if (seen.has(entry.id)) return;
    seen.add(entry.id);
    picked.push(entry);
  };
  // Rank by a numeric key computed once per entry; sorting indices
  // by that key is far cheaper than comparator sorts over thousands
  // of catalog entries with distance math inside the comparator.
  const byKey = (key: (entry: Entry) => number, count: number) => {
    const keys = entries.map(key);
    const order = entries
      .map((_, index) => index)
      .sort(
        (a, b) =>
          keys[a]! - keys[b]! || entries[a]!.distance - entries[b]!.distance,
      );
    for (let i = 0; i < Math.min(count, order.length); i++) {
      add(entries[order[i]!]);
    }
  };

  entries.slice(0, 12).forEach(add); // nearest to target
  if (oklabChroma(targetLab) > 0.03) {
    const complement: Oklab = [targetLab[0], -targetLab[1], -targetLab[2]];
    byKey((entry) => oklabDistance(complement, entry.lab), 5);
  }
  byKey((entry) => -entry.lab[0], 3); // lightest
  byKey((entry) => entry.lab[0], 3); // darkest
  byKey((entry) => entry.chroma, 4); // neutrals
  byKey((entry) => -entry.chroma, 3); // vivid anchors
  for (const anchor of referenceColors) {
    const anchorLab = hexToOklab(anchor);
    byKey((entry) => oklabDistance(anchorLab, entry.lab), 1);
  }
  entries.forEach(add); // fill any remaining slots by nearness
  return picked;
}

/**
 * Public view of the solver's candidate selection, for callers that
 * need the same diverse, mixable-only pool (e.g. the corrector).
 */
export function selectMixCandidates(
  target: string,
  paints: readonly CatalogPaint[],
  limit = 26,
): CatalogPaint[] {
  const targetLab = hexToOklab(target);
  return diverseEntries(
    mixableEntries(targetLab, paints),
    targetLab,
    limit,
  ).map((entry) => entry.paint);
}

const MAX_TOTAL_DROPS = 14;

function entryScore(
  distance: number,
  subset: readonly Entry[],
  drops: readonly number[],
): number {
  const totalDrops = drops.reduce((sum, value) => sum + value, 0);
  const cautionCount = subset.filter(
    (entry) => entry.physical.mixable === 'caution',
  ).length;
  return (
    distance +
    0.35 * Math.max(0, subset.length - 2) +
    0.05 * totalDrops +
    cautionCount * 0.7
  );
}

function buildResult(
  targetLab: Oklab,
  subset: readonly Entry[],
  drops: readonly number[],
  hex: string,
  distance: number,
): MixRecipeResult {
  const ingredients = subset
    .map((entry, index) => ({ paint: entry.paint, drops: drops[index]! }))
    .sort(
      (a, b) =>
        b.drops - a.drops || paintId(a.paint).localeCompare(paintId(b.paint)),
    );
  return {
    ingredients,
    hex,
    distance,
    score: entryScore(distance, subset, drops),
    confidence: confidenceForDistance(distance),
    reachable: distance <= 10,
    errorDirection: errorDirectionFromLabs(targetLab, hexToOklab(hex)),
    totalDrops: drops.reduce((sum, value) => sum + value, 0),
    physicalRisk: subset.some((entry) => entry.physical.mixable === 'caution')
      ? 'caution'
      : 'low',
  };
}

type Evaluated = { hex: string; distance: number };

function evaluateDrops(
  targetLab: Oklab,
  subset: readonly Entry[],
  drops: readonly number[],
): Evaluated {
  const hex = mixPigments(
    subset.map((entry, index) => ({
      hex: entry.paint.hex,
      drops: drops[index]!,
    })),
  );
  return { hex, distance: oklabDistance(targetLab, hexToOklab(hex)) };
}

/** Cheap Oklab-average proxy used only to shortlist subsets. */
function proxyBest(
  targetLab: Oklab,
  subset: readonly Entry[],
): { distance: number; weights: number[] } {
  const units = subset.length === 2 ? 10 : 6;
  let best = {
    distance: Infinity,
    weights: subset.map(() => 1 / subset.length),
  };
  const parts = new Array<number>(subset.length).fill(1);
  const visit = (index: number, remaining: number) => {
    if (index === subset.length - 1) {
      parts[index] = remaining;
      const weights = parts.map((part) => part / units);
      const lab: Oklab = [
        subset.reduce((sum, e, i) => sum + e.lab[0] * weights[i]!, 0),
        subset.reduce((sum, e, i) => sum + e.lab[1] * weights[i]!, 0),
        subset.reduce((sum, e, i) => sum + e.lab[2] * weights[i]!, 0),
      ];
      const distance = oklabDistance(targetLab, lab);
      if (distance < best.distance) best = { distance, weights };
      return;
    }
    for (
      let part = 1;
      part <= remaining - (subset.length - index - 1);
      part++
    ) {
      parts[index] = part;
      visit(index + 1, remaining - part);
    }
  };
  visit(0, units);
  return best;
}

/**
 * Refines continuous weights for one subset by coordinate descent on
 * the real spectral mix, then normalizes to practical integer drops
 * (fine ratios included, total capped, common factors reduced).
 */
function refineSubset(
  targetLab: Oklab,
  subset: readonly Entry[],
): MixRecipeResult {
  const cache = new Map<string, Evaluated>();
  const evaluateWeights = (weights: readonly number[]): Evaluated => {
    const drops = weights.map((w) => Math.max(1, Math.round(w * 60)));
    const key = drops.join(',');
    let result = cache.get(key);
    if (!result) {
      result = evaluateDrops(targetLab, subset, drops);
      cache.set(key, result);
    }
    return result;
  };

  const seeds: number[][] = [
    subset.map(() => 1 / subset.length),
    proxyBest(targetLab, subset).weights,
  ];
  if (subset.length <= 3) {
    for (let i = 0; i < subset.length; i++) {
      seeds.push(
        subset.map((_, index) =>
          index === i ? 0.55 : 0.45 / (subset.length - 1),
        ),
      );
    }
  }
  let weights = seeds[0]!;
  let best = evaluateWeights(weights);
  for (const seed of seeds.slice(1)) {
    const evaluated = evaluateWeights(seed);
    if (evaluated.distance < best.distance) {
      best = evaluated;
      weights = [...seed];
    }
  }

  for (const step of [0.14, 0.07, 0.035, 0.0175]) {
    for (let pass = 0; pass < 2; pass++) {
      let improved = false;
      for (let i = 0; i < subset.length; i++) {
        for (let j = 0; j < subset.length; j++) {
          if (i === j || weights[j]! - step < 0.03) continue;
          const candidate = [...weights];
          candidate[i] = candidate[i]! + step;
          candidate[j] = candidate[j]! - step;
          const evaluated = evaluateWeights(candidate);
          if (evaluated.distance < best.distance - 1e-9) {
            best = evaluated;
            weights = candidate;
            improved = true;
          }
        }
      }
      if (!improved) break;
    }
  }

  // Normalize to practical drops: try every total up to the cap and
  // keep the best score, so 1:7-style fine ratios survive while
  // needlessly large totals are penalized away.
  let bestResult: MixRecipeResult | undefined;
  const tried = new Set<string>();
  for (let total = subset.length; total <= MAX_TOTAL_DROPS; total++) {
    const raw = weights.map((w) => w * total);
    const drops = raw.map((value) => Math.max(1, Math.floor(value)));
    let sum = drops.reduce((acc, value) => acc + value, 0);
    const order = raw
      .map((value, index) => ({ index, frac: value - Math.floor(value) }))
      .sort((a, b) => b.frac - a.frac);
    let cursor = 0;
    while (sum < total) {
      drops[order[cursor % order.length]!.index]!++;
      sum++;
      cursor++;
    }
    while (sum > total) {
      const index = drops.indexOf(Math.max(...drops));
      if (drops[index]! <= 1) break;
      drops[index]!--;
      sum--;
    }
    const divisor = drops.reduce((acc, value) => {
      let a = acc;
      let b = value;
      while (b) [a, b] = [b, a % b];
      return a;
    });
    const reduced = drops.map((value) => value / divisor);
    const key = reduced.join(',');
    if (tried.has(key)) continue;
    tried.add(key);
    const evaluated = evaluateDrops(targetLab, subset, reduced);
    const result = buildResult(
      targetLab,
      subset,
      reduced,
      evaluated.hex,
      evaluated.distance,
    );
    if (!bestResult || result.score < bestResult.score) bestResult = result;
  }
  return bestResult!;
}

function ingredientSetKey(result: MixRecipeResult): string {
  return result.ingredients
    .map((item) => paintId(item.paint))
    .sort()
    .join('+');
}

function setJaccard(a: MixRecipeResult, b: MixRecipeResult): number {
  const setA = new Set(a.ingredients.map((item) => paintId(item.paint)));
  const setB = new Set(b.ingredients.map((item) => paintId(item.paint)));
  const intersection = [...setA].filter((id) => setB.has(id)).length;
  return intersection / (setA.size + setB.size - intersection);
}

/**
 * Picks alternatives that are really different: a different
 * ingredient set (low overlap) or a visibly different result color.
 * Only when nothing else exists (e.g. a two-paint pool) do ratio
 * variants of the same set fill the list.
 */
function pickAlternatives(
  results: MixRecipeResult[],
  max: number,
): MixRecipeResult[] {
  const sorted = [...results].sort(
    (a, b) => a.score - b.score || a.distance - b.distance,
  );
  const picked: MixRecipeResult[] = [];
  const seenHex = new Set<string>();
  for (const result of sorted) {
    if (picked.length >= max) break;
    if (seenHex.has(result.hex)) continue;
    const distinct = picked.every(
      (other) =>
        ingredientSetKey(other) !== ingredientSetKey(result) &&
        (setJaccard(other, result) <= 0.5 ||
          colorDistance(other.hex, result.hex) >= 4),
    );
    if (!distinct) continue;
    picked.push(result);
    seenHex.add(result.hex);
  }
  if (picked.length < max) {
    for (const result of sorted) {
      if (picked.length >= max) break;
      if (seenHex.has(result.hex)) continue;
      if (
        picked.some(
          (other) =>
            ingredientSetKey(other) === ingredientSetKey(result) &&
            colorDistance(other.hex, result.hex) < 3,
        )
      ) {
        continue;
      }
      picked.push(result);
      seenHex.add(result.hex);
    }
  }
  return picked.sort((a, b) => a.score - b.score || a.distance - b.distance);
}

type SolveOptions = {
  maxSize: number;
  /** When set, every recipe must include this paint (unlock search). */
  mustIncludeId?: string;
  tripleShortlist?: number;
  quadShortlist?: number;
};

function solvePool(
  targetLab: Oklab,
  pool: Entry[],
  options: SolveOptions,
): MixRecipeResult[] {
  if (pool.length < 2) return [];
  const mustInclude = options.mustIncludeId
    ? pool.find((entry) => paintId(entry.paint) === options.mustIncludeId)
    : undefined;
  if (options.mustIncludeId && !mustInclude) return [];

  // Pairs: every pair on a fine ratio grid, spectrally evaluated.
  const pairRatios: Array<[number, number]> = [
    [1, 1],
    [1, 2],
    [2, 1],
    [1, 3],
    [3, 1],
    [2, 3],
    [3, 2],
    [1, 5],
    [5, 1],
    [3, 5],
    [5, 3],
    [1, 7],
    [7, 1],
  ];
  type ScoredSubset = { subset: Entry[]; distance: number };
  const pairResults: MixRecipeResult[] = [];
  const pairSubsets: ScoredSubset[] = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const subset = [pool[i]!, pool[j]!];
      if (mustInclude && !subset.includes(mustInclude)) continue;
      let bestPair: MixRecipeResult | undefined;
      let bestPairScore = Infinity;
      for (const [a, b] of pairRatios) {
        const evaluated = evaluateDrops(targetLab, subset, [a, b]);
        const score = entryScore(evaluated.distance, subset, [a, b]);
        if (score < bestPairScore) {
          bestPairScore = score;
          bestPair = buildResult(
            targetLab,
            subset,
            [a, b],
            evaluated.hex,
            evaluated.distance,
          );
        }
      }
      pairResults.push(bestPair!);
      pairSubsets.push({ subset, distance: bestPair!.distance });
    }
  }
  // Refine the most promising pairs beyond the ratio grid.
  const refinedPairs = [...pairSubsets]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 12)
    .map(({ subset }) => refineSubset(targetLab, subset));

  const results = [...pairResults, ...refinedPairs];
  let frontier: ScoredSubset[] = [...pairSubsets]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 48);

  for (let size = 3; size <= options.maxSize; size++) {
    const shortlistSize =
      size === 3
        ? (options.tripleShortlist ?? 24)
        : (options.quadShortlist ?? 14);
    const candidates = new Map<string, ScoredSubset>();
    for (const { subset } of frontier) {
      for (const entry of pool) {
        if (subset.includes(entry)) continue;
        const next = [...subset, entry];
        const key = next
          .map((item) => paintId(item.paint))
          .sort()
          .join('+');
        if (candidates.has(key)) continue;
        candidates.set(key, {
          subset: next,
          distance: proxyBest(targetLab, next).distance,
        });
      }
    }
    const shortlisted = [...candidates.values()]
      .sort((a, b) => a.distance - b.distance)
      .slice(0, shortlistSize);
    if (!shortlisted.length) break;
    const refined = shortlisted.map(({ subset }) => ({
      subset,
      result: refineSubset(targetLab, subset),
    }));
    results.push(...refined.map((item) => item.result));
    frontier = refined
      .map((item) => ({ subset: item.subset, distance: item.result.distance }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 32);
  }
  return results;
}

/**
 * Best mixing recipes for a target from a paint pool. Only mixable
 * paints enter (air/gloss as caution, everything else non-pigment is
 * excluded), candidates are diverse (complements, light/dark,
 * neutrals, anchors — not only the nearest paints), subsets of 2-4
 * are searched when `advanced` or the pool is small (2-3 otherwise),
 * proportions are fine-grained and normalized to practical drops.
 * Returns up to 3 really different alternatives ordered by score;
 * each carries distance, confidence, reachability and error
 * direction. A far result is returned honestly with
 * confidence 'far' / reachable false instead of being dressed up.
 */
export function reverseMix(
  target: string,
  paints: readonly CatalogPaint[],
  advanced = false,
): MixRecipeResult[] {
  const targetLab = hexToOklab(target);
  const entries = mixableEntries(targetLab, paints);
  if (entries.length < 2) return [];
  const pool = diverseEntries(entries, targetLab, 26);
  const maxSize = advanced || entries.length <= 12 ? 4 : 3;
  return pickAlternatives(solvePool(targetLab, pool, { maxSize }), 3);
}

/**
 * Recipes from 2-4 paints the user picked by hand. Non-mixable picks
 * are dropped; every subset of 2..n is tried (a subset wins when the
 * extra paint only muddies the color), with fine proportions.
 * Returns up to 5 alternatives ordered by score.
 */
export function mixSelectedPaints(
  target: string,
  paints: readonly CatalogPaint[],
): MixRecipeResult[] {
  if (paints.length < 2 || paints.length > 4) return [];
  const targetLab = hexToOklab(target);
  const entries = mixableEntries(targetLab, paints);
  if (entries.length < 2) return [];
  const results: MixRecipeResult[] = [];
  const subsets: Entry[][] = [];
  const build = (start: number, current: Entry[]) => {
    if (current.length >= 2) subsets.push([...current]);
    if (current.length === entries.length) return;
    for (let i = start; i < entries.length; i++) {
      current.push(entries[i]!);
      build(i + 1, current);
      current.pop();
    }
  };
  build(0, []);
  for (const subset of subsets) {
    results.push(refineSubset(targetLab, subset));
  }
  return pickAlternatives(results, 5);
}

export type UnlockPaintResult = {
  /** The single catalog paint worth buying. */
  paint: CatalogPaint;
  /** Best recipe using owned paints plus this one. */
  recipe: MixRecipeResult;
  /** baselineDistance - recipe.distance. */
  improvement: number;
  /** Best digital distance achievable with owned paints alone. */
  baselineDistance: number;
  distance: number;
};

/**
 * Finds the single mixable catalog paint that most improves the best
 * recipe achievable with the owned paints ("buy only one that
 * unlocks the mix"). Candidates are pruned to a diverse shortlist
 * and each is solved with the owned pool, so the search stays
 * bounded on the full catalog. Returns null when nothing improves
 * the baseline by at least 1 distance point, or when there is no
 * mixable owned paint to unlock.
 */
export function findUnlockPaint(
  target: string,
  ownedPaints: readonly CatalogPaint[],
  catalogPaints: readonly CatalogPaint[],
): UnlockPaintResult | null {
  const targetLab = hexToOklab(target);
  const ownedEntries = mixableEntries(targetLab, ownedPaints);
  if (!ownedEntries.length) return null;
  const baselineDistance =
    ownedEntries.length >= 2
      ? (reverseMix(target, ownedPaints, true)[0]?.distance ??
        ownedEntries[0]!.distance)
      : ownedEntries[0]!.distance;

  const ownedIds = new Set(ownedEntries.map((entry) => paintId(entry.paint)));
  const ownedColors = new Set(
    ownedEntries.map(
      (entry) => `${entry.paint.hex.toLowerCase()}|${entry.physical.useKind}`,
    ),
  );
  const candidateEntries = mixableEntries(targetLab, catalogPaints).filter(
    (entry) =>
      !ownedIds.has(paintId(entry.paint)) &&
      !ownedColors.has(
        `${entry.paint.hex.toLowerCase()}|${entry.physical.useKind}`,
      ),
  );
  if (!candidateEntries.length) return null;
  const shortlist = diverseEntries(candidateEntries, targetLab, 16);
  const ownedPool = diverseEntries(ownedEntries, targetLab, 14);

  let best: UnlockPaintResult | undefined;
  for (const candidate of shortlist) {
    const pool = [...ownedPool, candidate];
    const results = solvePool(targetLab, pool, {
      maxSize: ownedEntries.length <= 6 ? 4 : 3,
      mustIncludeId: paintId(candidate.paint),
      tripleShortlist: 8,
      quadShortlist: 6,
    });
    const recipe = results.sort(
      (a, b) => a.score - b.score || a.distance - b.distance,
    )[0];
    if (!recipe) continue;
    const improvement = baselineDistance - recipe.distance;
    if (
      !best ||
      improvement > best.improvement ||
      (improvement === best.improvement &&
        paintId(candidate.paint) < paintId(best.paint))
    ) {
      best = {
        paint: candidate.paint,
        recipe,
        improvement,
        baselineDistance,
        distance: recipe.distance,
      };
    }
  }
  return best && best.improvement >= 1 ? best : null;
}

/** Desired direction after a dry test ("make it lighter", ...). */
export type TestFeedback =
  'lighter' | 'darker' | 'vivid' | 'muted' | 'warmer' | 'cooler' | 'match';

/**
 * Moves the aim color in the direction the user asked for after a
 * dry test, in Oklab, clamped back into sRGB. `feedback` is the
 * desired direction: 'lighter' returns a lighter aim than `target`,
 * 'vivid' a more chromatic one, 'warmer' one rotated toward
 * orange-yellow, and so on. Steps are deliberately small (one test
 * iteration, not a new color); call again for another step.
 */
export function adjustTargetForFeedback(
  target: string,
  feedback: TestFeedback,
): string {
  const [L, a, b] = hexToOklab(target);
  const chroma = oklabChroma([L, a, b]);
  const hue = oklabHue([L, a, b]);
  let next: Oklab = [L, a, b];
  switch (feedback) {
    case 'match':
      break;
    case 'lighter':
      next = [Math.min(0.98, L + 0.04), a, b];
      break;
    case 'darker':
      next = [Math.max(0.02, L - 0.04), a, b];
      break;
    case 'vivid': {
      const scale =
        chroma > 0.005 ? Math.min(0.32, chroma * 1.18 + 0.008) / chroma : 1;
      next = [L, a * scale, b * scale];
      break;
    }
    case 'muted':
      next = [L, a * 0.82, b * 0.82];
      break;
    case 'warmer':
    case 'cooler': {
      if (chroma <= 0.01) break;
      const warmHue = 60;
      const coolHue = 240;
      const goal = feedback === 'warmer' ? warmHue : coolHue;
      const shift = Math.max(-10, Math.min(10, hueDifference(goal, hue)));
      const radians = ((hue + shift) * Math.PI) / 180;
      next = [L, chroma * Math.cos(radians), chroma * Math.sin(radians)];
      break;
    }
  }
  return oklabToHex(next);
}
