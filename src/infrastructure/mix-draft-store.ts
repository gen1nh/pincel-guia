import { isHexColor } from '../domain/color/hex-color';
import {
  isRecipeFormula,
  type MixOriginNote,
  type RecipeFormula,
} from '../domain/color/saved-recipe';

const key = 'minipaint:mix-draft:v1';

/**
 * Origin of a mix brought from Find colors, the corrector or a shared
 * link. The domain type is being widened with the same fields
 * (`find-colors` source, decision path, digital distance, confidence,
 * dry-test feedback and observed HEX); this structural view keeps the
 * platform code compiling against both shapes and validates whatever
 * a draft, backup or shared link actually carries.
 */
export type MixOrigin = Omit<MixOriginNote, 'source'> & {
  source: MixOriginNote['source'] | 'find-colors';
  /** Decision path: owned, mix, buy, unlock, correction or share. */
  path?: string;
  /** Digital (Oklab) distance to the target, never a physical score. */
  distance?: number;
  /** Confidence label for testing, e.g. good, approx or far. */
  confidence?: string;
  /** Dry-test feedback slug, e.g. lighter, darker, vivid or muted. */
  testFeedback?: string;
  /** HEX observed on the dried test swatch, when the user records it. */
  observedHex?: string;
};

export type MixDraft = RecipeFormula & {
  origin?: MixOrigin;
};

const originSources = new Set([
  'find-colors',
  'correction',
  'correction-fresh',
  'share',
]);

function isShortText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 40;
}

export function isMixOrigin(value: unknown): value is MixOrigin {
  if (!value || typeof value !== 'object') return false;
  const note = value as Partial<MixOrigin>;
  return (
    typeof note.source === 'string' &&
    originSources.has(note.source) &&
    typeof note.targetHex === 'string' &&
    isHexColor(note.targetHex) &&
    (note.currentHex === undefined ||
      (typeof note.currentHex === 'string' && isHexColor(note.currentHex))) &&
    (note.currentDrops === undefined ||
      (typeof note.currentDrops === 'number' &&
        Number.isFinite(note.currentDrops) &&
        note.currentDrops >= 0)) &&
    (note.targetName === undefined ||
      (typeof note.targetName === 'string' && note.targetName.length <= 120)) &&
    (note.path === undefined || isShortText(note.path)) &&
    (note.distance === undefined ||
      (typeof note.distance === 'number' &&
        Number.isFinite(note.distance) &&
        note.distance >= 0 &&
        note.distance <= 1000)) &&
    (note.confidence === undefined || isShortText(note.confidence)) &&
    (note.testFeedback === undefined || isShortText(note.testFeedback)) &&
    (note.observedHex === undefined ||
      (typeof note.observedHex === 'string' && isHexColor(note.observedHex)))
  );
}

export function readMixDraft(): MixDraft | undefined {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!isRecipeFormula(raw)) return undefined;
    const candidate = raw as MixDraft;
    if (candidate.origin !== undefined && !isMixOrigin(candidate.origin)) {
      const { origin: _ignored, ...rest } = candidate;
      void _ignored;
      return rest;
    }
    return candidate;
  } catch {
    return undefined;
  }
}

export function writeMixDraft(draft?: MixDraft) {
  if (draft) localStorage.setItem(key, JSON.stringify(draft));
  else localStorage.removeItem(key);
}
