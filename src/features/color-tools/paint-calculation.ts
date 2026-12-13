import type { CatalogPaint } from '../../domain/color/catalog';
import { correctMix } from '../../domain/color/correct';
import {
  matchPaints,
  mixSelectedPaints,
  reverseMix,
} from '../../domain/color/match';

export type MixSearchRequest = {
  type: 'mix';
  target: string;
  paints: CatalogPaint[];
  selected: boolean;
  advanced: boolean;
};

export type CorrectionRequest = {
  type: 'correction';
  current: string;
  target: string;
  drops: number;
  paints: CatalogPaint[];
};

export type CorrectionCalculationResult = {
  adjustments: ReturnType<typeof correctMix>;
  freshRecipes: ReturnType<typeof reverseMix>;
  closestPaint?: { paint: CatalogPaint; distance: number };
};

export type PaintCalculation = MixSearchRequest | CorrectionRequest;
export type PaintCalculationResult<T extends PaintCalculation> =
  T extends CorrectionRequest
    ? CorrectionCalculationResult
    : ReturnType<typeof reverseMix>;

export function calculatePaint(request: PaintCalculation) {
  if (request.type === 'correction') {
    const adjustments = correctMix(
      request.current,
      request.target,
      request.drops,
      request.paints,
    );
    const freshRecipes = reverseMix(request.target, request.paints, true);
    const closestPaint = matchPaints(request.target, request.paints, 1)[0];
    return {
      adjustments,
      freshRecipes,
      closestPaint,
    } satisfies CorrectionCalculationResult;
  }
  return request.selected
    ? mixSelectedPaints(request.target, request.paints)
    : reverseMix(request.target, request.paints, request.advanced);
}
