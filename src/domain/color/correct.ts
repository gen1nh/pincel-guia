import { paintId, type CatalogPaint } from './catalog';
import {
  classifyPaintPhysical,
  mixRiskForPaints,
  type PaintMixRisk,
} from './finish';
import {
  colorDistance,
  colorErrorDirection,
  confidenceForDistance,
  selectMixCandidates,
  type ColorErrorDirection,
  type MixConfidence,
} from './match';
import { mixPigments } from './spectral-mix';

export type CorrectionAddition = {
  paint: CatalogPaint;
  drops: number;
};

export type CorrectionSuggestion = {
  paint: CatalogPaint;
  added: number;
  additions: CorrectionAddition[];
  hex: string;
  /** Digital Oklab distance to the target (x100). */
  distance: number;
  /** Ranking score: distance plus simplicity/risk penalties. */
  score: number;
  confidence: MixConfidence;
  reachable: boolean;
  errorDirection: ColorErrorDirection;
  physicalRisk: PaintMixRisk;
};

function singleDropSteps(drops: number): number[] {
  const maxAdd = Math.min(200, Math.max(drops * 12, 40));
  const base = [
    1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 25, 30, 40, 50, 65, 80, 100, 130, 160,
    200,
  ];
  return base.filter((value) => value <= maxAdd);
}

function comboDropSteps(drops: number): number[] {
  const maxAdd = Math.min(160, Math.max(drops * 10, 32));
  const base = [1, 2, 4, 8, 14, 24, 40, 65, 100, 140];
  return base.filter((value) => value <= maxAdd);
}

function buildSuggestion(
  target: string,
  additions: CorrectionAddition[],
  hex: string,
  distance: number,
): CorrectionSuggestion {
  const added = additions.reduce((sum, item) => sum + item.drops, 0);
  const cautionCount = additions.filter(
    (item) => classifyPaintPhysical(item.paint).mixable === 'caution',
  ).length;
  return {
    paint: additions[0]!.paint,
    added,
    additions,
    hex,
    distance,
    score:
      distance + 0.35 * Math.max(0, additions.length - 1) + cautionCount * 0.7,
    confidence: confidenceForDistance(distance),
    reachable: distance <= 10,
    errorDirection: colorErrorDirection(target, hex),
    physicalRisk: mixRiskForPaints(additions.map((item) => item.paint)),
  };
}

function additionSetKey(suggestion: CorrectionSuggestion): string {
  return suggestion.additions
    .map((item) => paintId(item.paint))
    .sort()
    .join('+');
}

/**
 * Suggests drops to add to an existing mix to move it toward the
 * target. Only mixable paints are suggested (never thinner, varnish,
 * cleaner, medium, spray, primer, wash, contrast, metallic,
 * fluorescent or transparent products; air/gloss only as caution),
 * candidates are diverse (nearest, complements, light/dark, neutrals,
 * anchors), and alternatives use distinct addition sets. Results
 * carry distance, confidence, reachability and error direction; a
 * suggestion that stays far says so instead of promising an exact
 * correction.
 */
export function correctMix(
  current: string,
  target: string,
  drops: number,
  paints: readonly CatalogPaint[],
): CorrectionSuggestion[] {
  if (!Number.isSafeInteger(drops) || drops < 1 || drops > 10000) {
    throw new RangeError('Invalid drops');
  }
  const before = colorDistance(current, target);
  if (before === 0 || !paints.length) return [];

  const candidates = selectMixCandidates(target, paints, 22);
  if (!candidates.length) return [];

  const steps1 = singleDropSteps(drops);
  const allSingle: CorrectionSuggestion[] = [];
  const bestPerPaint: CorrectionSuggestion[] = [];

  for (const paint of candidates) {
    let chosen: CorrectionSuggestion | undefined;
    for (const added of steps1) {
      const hex = mixPigments([
        { hex: current, drops },
        { hex: paint.hex, drops: added },
      ]);
      const distance = colorDistance(hex, target);
      if (distance >= before) continue;
      const entry = buildSuggestion(
        target,
        [{ paint, drops: added }],
        hex,
        distance,
      );
      allSingle.push(entry);
      if (!chosen || distance + 0.35 < chosen.distance) {
        chosen = entry;
      }
    }
    if (chosen) bestPerPaint.push(chosen);
  }

  if (candidates.length === 1) {
    return allSingle
      .sort((a, b) => a.score - b.score || a.added - b.added)
      .slice(0, 5);
  }

  bestPerPaint.sort((a, b) => a.score - b.score);
  const bestSingleDistance = bestPerPaint[0]?.distance ?? before;

  const combos2: CorrectionSuggestion[] = [];
  if (candidates.length >= 2 && bestSingleDistance > 3) {
    const seedPaints = [
      ...new Set(bestPerPaint.slice(0, 4).map((x) => x.paint)),
    ].slice(0, 4);
    const enhancers = [...new Set(candidates.slice(0, 9))];
    const steps2 = comboDropSteps(drops);
    const seenPairs = new Map<string, CorrectionSuggestion>();

    for (const paintA of seedPaints) {
      for (const paintB of enhancers) {
        if (paintA === paintB) continue;
        const pairKey = [paintId(paintA), paintId(paintB)].sort().join('+');
        for (const dropsA of steps2) {
          for (const dropsB of steps2) {
            const hex = mixPigments([
              { hex: current, drops },
              { hex: paintA.hex, drops: dropsA },
              { hex: paintB.hex, drops: dropsB },
            ]);
            const distance = colorDistance(hex, target);
            if (distance >= before || distance + 1.0 >= bestSingleDistance) {
              continue;
            }
            const totalAdded = dropsA + dropsB;
            const prev = seenPairs.get(pairKey);
            if (
              !prev ||
              distance + 0.4 < prev.distance ||
              (Math.abs(distance - prev.distance) <= 0.4 &&
                totalAdded < prev.added)
            ) {
              seenPairs.set(
                pairKey,
                buildSuggestion(
                  target,
                  [
                    { paint: paintA, drops: dropsA },
                    { paint: paintB, drops: dropsB },
                  ],
                  hex,
                  distance,
                ),
              );
            }
          }
        }
      }
    }
    combos2.push(...seenPairs.values());
  }

  combos2.sort((a, b) => a.score - b.score);
  const bestTwoDistance = Math.min(
    bestSingleDistance,
    combos2[0]?.distance ?? bestSingleDistance,
  );

  const combos3: CorrectionSuggestion[] = [];
  if (candidates.length >= 3 && bestTwoDistance > 6 && combos2.length > 0) {
    const topTwos = combos2.slice(0, 3);
    const extraAnchors = candidates.slice(0, 7);
    const thirdAmounts = comboDropSteps(drops).slice(0, 6);
    const seenTriples = new Map<string, CorrectionSuggestion>();

    for (const baseCombo of topTwos) {
      const existingPaints = new Set(baseCombo.additions.map((x) => x.paint));
      for (const paintC of extraAnchors) {
        if (existingPaints.has(paintC)) continue;
        const tripleKey = [
          ...baseCombo.additions.map((x) => paintId(x.paint)),
          paintId(paintC),
        ]
          .sort()
          .join('+');
        for (const dropsC of thirdAmounts) {
          const additions = [
            ...baseCombo.additions,
            { paint: paintC, drops: dropsC },
          ];
          const hex = mixPigments([
            { hex: current, drops },
            ...additions.map((x) => ({ hex: x.paint.hex, drops: x.drops })),
          ]);
          const distance = colorDistance(hex, target);
          if (distance >= before || distance + 1.2 >= bestTwoDistance) continue;
          const totalAdded = baseCombo.added + dropsC;
          const prev = seenTriples.get(tripleKey);
          if (
            !prev ||
            distance + 0.4 < prev.distance ||
            (Math.abs(distance - prev.distance) <= 0.4 &&
              totalAdded < prev.added)
          ) {
            seenTriples.set(
              tripleKey,
              buildSuggestion(target, additions, hex, distance),
            );
          }
        }
      }
    }
    combos3.push(...seenTriples.values());
  }

  // Distinct alternatives: one entry per addition set, best score
  // first, so the list is not five amounts of the same paint.
  const bySet = new Map<string, CorrectionSuggestion>();
  for (const suggestion of [...bestPerPaint, ...combos2, ...combos3]) {
    const key = additionSetKey(suggestion);
    const prev = bySet.get(key);
    if (!prev || suggestion.score < prev.score) bySet.set(key, suggestion);
  }
  return [...bySet.values()]
    .sort((a, b) => a.score - b.score || a.distance - b.distance)
    .slice(0, 5);
}
