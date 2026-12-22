import { isHexColor } from './hex-color';
import { isPrimerSetup, type PrimerSetup } from './primer';
import { isPreparation, type Preparation } from './dilution';
import { isPieceSize, type PieceSize } from './paint-usage';
import type { MixConfidence, TestFeedback } from './match';

export type RecipePaint = {
  name: string;
  brand: string;
  hex: string;
  drops: number;
  tintingStrength?: number;
  code?: string;
  range?: string;
  /**
   * Stable catalog paint id (see catalog.paintId), when known.
   * Named paintId, not id: the mixer UI already uses a numeric
   * local `id` on its paint rows (MixPaint), and a string `id`
   * here would make that intersection `never`.
   */
  paintId?: string;
};

/** Which decision path produced a recipe in Encontrar cores. */
export type MixOriginPath =
  | 'owned-paint'
  | 'mix-owned'
  | 'buy-paint'
  | 'unlock-paint'
  | 'correction'
  | 'fresh-mix'
  | 'shared';

/**
 * Why a recipe exists: where it came from, what target it aimed at
 * and how the dry test went. Preserved through save, backup merge
 * and share links so a recipe never loses its context.
 */
export type MixOriginNote = {
  source: 'find-colors' | 'correction' | 'correction-fresh' | 'share';
  currentHex?: string;
  currentDrops?: number;
  targetHex: string;
  targetName?: string;
  path?: MixOriginPath;
  /** Digital distance to the target when the recipe was suggested. */
  distance?: number;
  confidence?: MixConfidence;
  /** Last dry-test feedback direction given by the user. */
  testFeedback?: TestFeedback;
  /** Hex the user observed after the dry test, when recorded. */
  observedHex?: string;
};

export type RecipeFormula = {
  paints: RecipePaint[];
  thinner: number;
  hex: string;
  preparation?: Preparation;
  primer?: PrimerSetup;
  origin?: MixOriginNote;
  /**
   * Piece size behind the drop estimate, when the person informed
   * one in the mixer. Optional and additive: older recipes, drafts
   * and backups without it stay valid.
   */
  piece?: PieceSize;
};

export type SavedRecipe = RecipeFormula & {
  id: string;
  name: string;
  applicationNote?: string;
};

const originSources: readonly MixOriginNote['source'][] = [
  'find-colors',
  'correction',
  'correction-fresh',
  'share',
];
const originPaths: readonly MixOriginPath[] = [
  'owned-paint',
  'mix-owned',
  'buy-paint',
  'unlock-paint',
  'correction',
  'fresh-mix',
  'shared',
];
const confidences: readonly MixConfidence[] = ['good', 'approximation', 'far'];
const feedbacks: readonly TestFeedback[] = [
  'lighter',
  'darker',
  'vivid',
  'muted',
  'warmer',
  'cooler',
  'match',
];

export function isMixOriginNote(value: unknown): value is MixOriginNote {
  if (!value || typeof value !== 'object') return false;
  const origin = value as MixOriginNote;
  return (
    originSources.includes(origin.source) &&
    isHexColor(origin.targetHex) &&
    (origin.currentHex === undefined || isHexColor(origin.currentHex)) &&
    (origin.currentDrops === undefined ||
      (Number.isSafeInteger(origin.currentDrops) &&
        origin.currentDrops >= 1 &&
        origin.currentDrops <= 10000)) &&
    (origin.targetName === undefined ||
      (typeof origin.targetName === 'string' &&
        origin.targetName.length <= 120)) &&
    (origin.path === undefined || originPaths.includes(origin.path)) &&
    (origin.distance === undefined ||
      (typeof origin.distance === 'number' &&
        Number.isFinite(origin.distance) &&
        origin.distance >= 0 &&
        origin.distance <= 200)) &&
    (origin.confidence === undefined ||
      confidences.includes(origin.confidence)) &&
    (origin.testFeedback === undefined ||
      feedbacks.includes(origin.testFeedback)) &&
    (origin.observedHex === undefined || isHexColor(origin.observedHex))
  );
}

export function isRecipeFormula(value: unknown): value is RecipeFormula {
  if (!value || typeof value !== 'object') return false;
  const r = value as RecipeFormula;
  return (
    (r.preparation === undefined || isPreparation(r.preparation)) &&
    (r.primer === undefined || isPrimerSetup(r.primer)) &&
    (r.origin === undefined || isMixOriginNote(r.origin)) &&
    (r.piece === undefined || isPieceSize(r.piece)) &&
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
        (p.paintId === undefined ||
          (typeof p.paintId === 'string' && p.paintId.length <= 300)) &&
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

/** Copies a recipe paint preserving every field, including paintId. */
export function recipePaint({
  name,
  brand,
  hex,
  drops,
  tintingStrength,
  code,
  range,
  paintId,
}: RecipePaint): RecipePaint {
  return { name, brand, hex, drops, tintingStrength, code, range, paintId };
}

function originKey(origin: MixOriginNote | undefined) {
  if (!origin) return null;
  return [
    origin.source,
    origin.path ?? null,
    origin.targetHex.toLowerCase(),
    origin.targetName ?? null,
    origin.currentHex?.toLowerCase() ?? null,
    origin.currentDrops ?? null,
    origin.distance ?? null,
    origin.confidence ?? null,
    origin.testFeedback ?? null,
    origin.observedHex?.toLowerCase() ?? null,
  ];
}

// Compare recipe content, not backup IDs or object property order.
// Origin is content: the same drops aimed at a different target, or
// with a different dry-test outcome, are different recipes.
export function recipeKey(r: SavedRecipe) {
  return JSON.stringify([
    r.name,
    r.applicationNote?.trim() || null,
    r.thinner,
    r.preparation?.application ?? null,
    r.preparation?.diluent ?? null,
    r.hex.toLowerCase(),
    r.primer
      ? [
          r.primer.hex,
          r.primer.layers,
          r.primer.tested,
          r.primer.coveragePerLayer ?? null,
          r.primer.opacity ?? null,
        ]
      : null,
    originKey(r.origin),
    r.piece
      ? [
          r.piece.presetId ?? null,
          r.piece.heightCm ?? null,
          r.piece.areaCm2,
          r.piece.coats,
          r.piece.coverageCm2PerDrop,
          r.piece.wastePercent,
        ]
      : null,
    r.paints.map((p) => [
      p.name,
      p.brand,
      p.hex.toLowerCase(),
      p.drops,
      p.tintingStrength ?? 1,
      p.code ?? null,
      p.range ?? null,
      p.paintId ?? null,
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
