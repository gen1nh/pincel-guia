import { isHexColor } from './hex-color';
import { isPrimerSetup, type PrimerSetup } from './primer';
import { isPreparation, type Preparation } from './dilution';

export type RecipePaint = {
  name: string;
  brand: string;
  hex: string;
  drops: number;
  tintingStrength?: number;
  code?: string;
  range?: string;
};
export type MixOriginNote = {
  source: 'correction' | 'correction-fresh' | 'share';
  currentHex?: string;
  currentDrops?: number;
  targetHex: string;
  targetName?: string;
};
export type RecipeFormula = {
  paints: RecipePaint[];
  thinner: number;
  hex: string;
  preparation?: Preparation;
  primer?: PrimerSetup;
};
export type SavedRecipe = RecipeFormula & {
  id: string;
  name: string;
  applicationNote?: string;
};

export function isRecipeFormula(value: unknown): value is RecipeFormula {
  if (!value || typeof value !== 'object') return false;
  const r = value as RecipeFormula;
  return (
    (r.preparation === undefined || isPreparation(r.preparation)) &&
    (r.primer === undefined || isPrimerSetup(r.primer)) &&
    isHexColor(r.hex) &&
    Number.isSafeInteger(r.thinner) &&
    r.thinner >= 0 &&
    r.thinner <= 10000 &&
    Array.isArray(r.paints) &&
    r.paints.length > 0 &&
    r.paints.length <= 100 &&
    r.paints.every(
      (p) =>
        p &&
        typeof p.name === 'string' &&
        typeof p.brand === 'string' &&
        (p.code === undefined || typeof p.code === 'string') &&
        (p.range === undefined || typeof p.range === 'string') &&
        isHexColor(p.hex) &&
        Number.isSafeInteger(p.drops) &&
        p.drops >= 1 &&
        p.drops <= 10000 &&
        (p.tintingStrength === undefined ||
          (typeof p.tintingStrength === 'number' &&
            Number.isFinite(p.tintingStrength) &&
            p.tintingStrength >= 0.1 &&
            p.tintingStrength <= 5)),
    )
  );
}

export function isSavedRecipe(value: unknown): value is SavedRecipe {
  if (!isRecipeFormula(value)) return false;
  const r = value as SavedRecipe;
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    (r.applicationNote === undefined ||
      (typeof r.applicationNote === 'string' &&
        r.applicationNote.length <= 240))
  );
}

export function recipePaint({
  name,
  brand,
  hex,
  drops,
  tintingStrength,
  code,
  range,
}: RecipePaint): RecipePaint {
  return { name, brand, hex, drops, tintingStrength, code, range };
}

// Compare recipe content, not backup IDs or object property order.
export function recipeKey(r: SavedRecipe) {
  return JSON.stringify([
    r.name,
    r.applicationNote?.trim() || null,
    r.thinner,
    r.preparation?.application ?? null,
    r.preparation?.diluent ?? null,
    r.hex.toLowerCase(),
    r.primer ? [r.primer.hex, r.primer.layers, r.primer.tested] : null,
    r.paints.map((p) => [
      p.name,
      p.brand,
      p.hex.toLowerCase(),
      p.drops,
      p.tintingStrength ?? 1,
      p.code ?? null,
      p.range ?? null,
    ]),
  ]);
}
export function mergeRecipeBackup(
  existing: SavedRecipe[],
  incoming: SavedRecipe[],
  newId: () => string,
) {
  const result = [...existing];
  const keys = new Set(existing.map(recipeKey));
  for (const r of incoming) {
    const key = recipeKey(r);
    if (keys.has(key)) continue;
    keys.add(key);
    result.push({ ...r, id: newId() });
  }
  return result;
}

export function paintBrandLabel(brand: string) {
  return brand === 'Personalizada' ? '' : brand;
}
