import type { Preparation } from '../../domain/color/dilution';
import type { PrimerSetup } from '../../domain/color/primer';
import type { PieceSize } from '../../domain/color/paint-usage';
import { recipePaint, type RecipePaint } from '../../domain/color/saved-recipe';

/**
 * A mixer row. `rowId` is only the local row identity; the catalog
 * paint identity lives in `RecipePaint.id` (plus code/range) and must
 * survive draft, save, share and backup untouched.
 */
export type MixPaint = RecipePaint & { rowId: number };

/** Clean example mix the mixer opens with and "Limpar mistura" returns to. */
export const defaultMixPaints: MixPaint[] = [
  { rowId: 1, name: 'Preto', brand: 'Personalizada', hex: '#202020', drops: 2 },
  {
    rowId: 2,
    name: 'Vermelho',
    brand: 'Personalizada',
    hex: '#b82d32',
    drops: 5,
  },
];

/**
 * Strip mixer-only fields while preserving catalog identity
 * (id/code/range) and tinting strength. The domain `recipePaint`
 * owns the field list; the id is re-attached here so an older domain
 * build cannot silently drop it.
 */
export function recipePaintPreservingIdentity(paint: RecipePaint): RecipePaint {
  const base = recipePaint(paint) as RecipePaint & { id?: string };
  const id = (paint as { id?: unknown }).id;
  if (typeof id === 'string' && id.length > 0 && base.id === undefined) {
    base.id = id;
  }
  if (base.id === undefined) delete base.id;
  return base;
}

export function mixFormula(
  paints: MixPaint[],
  preparation: Preparation,
  thinner: number,
): string {
  return JSON.stringify([paints, preparation, thinner]);
}

export function mixSnapshot(
  paints: MixPaint[],
  preparation: Preparation,
  thinner: number,
  primer: PrimerSetup | undefined,
  piece?: PieceSize,
): string {
  return JSON.stringify([
    mixFormula(paints, preparation, thinner),
    primer,
    piece ?? null,
  ]);
}

/**
 * Baseline for the clean default mix. resetMix must move the baseline here:
 * with a restored draft the baseline starts null, so without this the
 * persist effect treats the clean mix as an edit, re-saves it as a draft,
 * and a reload "restores" what the user just cleared.
 */
export function defaultMixSnapshot(): string {
  return mixSnapshot(
    defaultMixPaints.map((paint) => ({ ...paint })),
    { application: 'color' },
    0,
    undefined,
  );
}

/**
 * Result of applying a scale sample to the pair being compared.
 * A sample extreme (8:0 or 0:8) removes that paint instead of ever
 * writing 0 drops, which the spectral mix and the recipe validator
 * both reject. Other paints keep their current drops.
 */
export function applyScaleSample(
  paints: MixPaint[],
  firstRowId: number,
  secondRowId: number,
  sampleDrops: readonly [number, number],
): MixPaint[] {
  return paints.flatMap((paint) => {
    if (paint.rowId === firstRowId) {
      return sampleDrops[0] >= 1 ? [{ ...paint, drops: sampleDrops[0] }] : [];
    }
    if (paint.rowId === secondRowId) {
      return sampleDrops[1] >= 1 ? [{ ...paint, drops: sampleDrops[1] }] : [];
    }
    return [paint];
  });
}

/**
 * Percentage of each paint in the whole resulting formula (not just
 * the compared pair), keyed by rowId. Removed extreme paints are
 * absent from the result.
 */
export function scaleFormulaPercentages(
  paints: MixPaint[],
  firstRowId: number,
  secondRowId: number,
  sampleDrops: readonly [number, number],
): Map<number, number> {
  const resulting = applyScaleSample(
    paints,
    firstRowId,
    secondRowId,
    sampleDrops,
  );
  const total = resulting.reduce((sum, paint) => sum + paint.drops, 0);
  return new Map(
    resulting.map((paint) => [
      paint.rowId,
      total > 0 ? (paint.drops / total) * 100 : 0,
    ]),
  );
}
