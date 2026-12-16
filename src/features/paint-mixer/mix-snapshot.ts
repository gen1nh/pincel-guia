import type { Preparation } from '../../domain/color/dilution';
import type { PrimerSetup } from '../../domain/color/primer';
import type { RecipePaint } from '../../domain/color/saved-recipe';

export type MixPaint = RecipePaint & { id: number };

/** Clean example mix the mixer opens with and "Limpar mistura" returns to. */
export const defaultMixPaints: MixPaint[] = [
  { id: 1, name: 'Preto', brand: 'Personalizada', hex: '#202020', drops: 2 },
  {
    id: 2,
    name: 'Vermelho',
    brand: 'Personalizada',
    hex: '#b82d32',
    drops: 5,
  },
];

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
): string {
  return JSON.stringify([mixFormula(paints, preparation, thinner), primer]);
}

/**
 * Baseline for the clean default mix. resetMix must move the baseline here:
 * with a restored draft the baseline starts null, so without this the
 * persist effect treats the clean mix as an edit, re-saves it as a draft,
 * and a reload "restores" what was just cleared.
 */
export function defaultMixSnapshot(): string {
  return mixSnapshot(
    defaultMixPaints.map((paint) => ({ ...paint })),
    { application: 'color' },
    0,
    undefined,
  );
}
