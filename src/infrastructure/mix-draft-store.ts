import {
  isHexColor,
} from '../domain/color/hex-color';
import {
  isRecipeFormula,
  type MixOriginNote,
  type RecipeFormula,
} from '../domain/color/saved-recipe';

const key = 'minipaint:mix-draft:v1';
export type MixDraft = RecipeFormula & {
  origin?: MixOriginNote;
};

function isOriginNote(value: unknown): value is MixOriginNote {
  if (!value || typeof value !== 'object') return false;
  const note = value as Partial<MixOriginNote>;
  return (
    (note.source === 'correction' ||
      note.source === 'correction-fresh' ||
      note.source === 'share') &&
    typeof note.targetHex === 'string' &&
    isHexColor(note.targetHex) &&
    (note.currentHex === undefined ||
      (typeof note.currentHex === 'string' && isHexColor(note.currentHex))) &&
    (note.currentDrops === undefined ||
      (typeof note.currentDrops === 'number' &&
        Number.isFinite(note.currentDrops))) &&
    (note.targetName === undefined || typeof note.targetName === 'string')
  );
}

export function readMixDraft(): MixDraft | undefined {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!isRecipeFormula(raw)) return undefined;
    const candidate = raw as MixDraft;
    if (candidate.origin !== undefined && !isOriginNote(candidate.origin)) {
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
