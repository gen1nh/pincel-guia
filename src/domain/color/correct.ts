import { referenceColors } from './reference-colors';
import type { CatalogPaint } from './catalog';
import { colorDistance, matchPaints } from './match';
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
  distance: number;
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

function paintId(paint: CatalogPaint): string {
  return `${paint.brand}|${paint.name}|${paint.hex}`;
}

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

  const nearTarget = matchPaints(target, paints, 18).map((x) => x.paint);
  const anchors: CatalogPaint[] = [];
  const candidates = [...nearTarget];
  for (const anchor of referenceColors) {
    const paint = matchPaints(anchor, paints, 1)[0]?.paint;
    if (!paint) continue;
    if (!anchors.includes(paint)) anchors.push(paint);
    if (!candidates.includes(paint)) candidates.push(paint);
  }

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
      const entry: CorrectionSuggestion = {
        paint,
        added,
        additions: [{ paint, drops: added }],
        hex,
        distance,
      };
      allSingle.push(entry);
      if (!chosen || distance + 0.35 < chosen.distance) {
        chosen = entry;
      }
    }
    if (chosen) bestPerPaint.push(chosen);
  }

  if (candidates.length === 1) {
    return allSingle.sort((a, b) => a.distance - b.distance).slice(0, 5);
  }

  bestPerPaint.sort((a, b) => a.distance - b.distance);
  const bestSingleDistance = bestPerPaint[0]?.distance ?? before;

  const combos2: CorrectionSuggestion[] = [];
  if (candidates.length >= 2 && bestSingleDistance > 3) {
    const seedPaints = [
      ...new Set([
        ...bestPerPaint.slice(0, 4).map((x) => x.paint),
        ...nearTarget.slice(0, 4),
      ]),
    ].slice(0, 4);
    const enhancers = [
      ...new Set([...nearTarget.slice(0, 4), ...anchors]),
    ].slice(0, 9);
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
              seenPairs.set(pairKey, {
                paint: paintA,
                added: totalAdded,
                additions: [
                  { paint: paintA, drops: dropsA },
                  { paint: paintB, drops: dropsB },
                ],
                hex,
                distance,
              });
            }
          }
        }
      }
    }
    combos2.push(...seenPairs.values());
  }

  combos2.sort((a, b) => a.distance - b.distance);
  const bestTwoDistance = Math.min(
    bestSingleDistance,
    combos2[0]?.distance ?? bestSingleDistance,
  );

  const combos3: CorrectionSuggestion[] = [];
  if (candidates.length >= 3 && bestTwoDistance > 6 && combos2.length > 0) {
    const topTwos = combos2.slice(0, 3);
    const extraAnchors = [
      ...new Set([...nearTarget.slice(0, 2), ...anchors.slice(0, 5)]),
    ];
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
            seenTriples.set(tripleKey, {
              paint: baseCombo.paint,
              added: totalAdded,
              additions,
              hex,
              distance,
            });
          }
        }
      }
    }
    combos3.push(...seenTriples.values());
  }

  return [...bestPerPaint, ...combos2, ...combos3]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 5);
}
