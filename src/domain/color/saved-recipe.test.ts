import { describe, expect, it } from 'vitest';
import {
  isMixOriginNote,
  isSavedRecipe,
  mergeRecipeBackup,
  recipeKey,
  recipePaint,
  type SavedRecipe,
} from './saved-recipe';

const recipe: SavedRecipe = {
  id: 'a',
  name: 'Test',
  hex: '#abcdef',
  thinner: 0,
  paints: [
    {
      name: 'Blue',
      brand: 'Test',
      hex: '#0000ff',
      drops: 2,
      tintingStrength: 1.5,
    },
  ],
};

describe('saved recipe validation', () => {
  it('accepts a calibrated recipe', () => {
    expect(isSavedRecipe(recipe)).toBe(true);
  });

  it('rejects invalid amounts and colors', () => {
    expect(isSavedRecipe({ ...recipe, thinner: -1 })).toBe(false);
    expect(
      isSavedRecipe({
        ...recipe,
        paints: [{ ...recipe.paints[0]!, hex: 'invalid' }],
      }),
    ).toBe(false);
  });

  it('imports only new recipe content', () => {
    const other = { ...recipe, name: 'Other' };
    expect(
      mergeRecipeBackup(
        [recipe],
        [{ ...recipe, id: 'different' }, other, other],
        () => 'new',
      ),
    ).toEqual([recipe, { ...other, id: 'new' }]);
  });
});

describe('recipe origin and paint identity', () => {
  const withOrigin: SavedRecipe = {
    ...recipe,
    paints: [
      {
        ...recipe.paints[0]!,
        code: 'B1',
        range: 'Base',
        paintId: 'paint:["Test","Base","B1","Blue","#0000ff"]',
      },
    ],
    origin: {
      source: 'find-colors',
      path: 'unlock-paint',
      targetHex: '#2040c0',
      distance: 2.4,
      confidence: 'good',
      testFeedback: 'lighter',
      observedHex: '#2a4ac8',
    },
  };

  it('validates and preserves origin and paintId', () => {
    expect(isSavedRecipe(withOrigin)).toBe(true);
    expect(isMixOriginNote(withOrigin.origin)).toBe(true);
    expect(isMixOriginNote({ source: 'guess', targetHex: '#2040c0' })).toBe(
      false,
    );
    expect(
      isMixOriginNote({
        source: 'find-colors',
        targetHex: '#2040c0',
        confidence: 'exact',
      }),
    ).toBe(false);
    expect(
      isSavedRecipe({
        ...withOrigin,
        origin: { source: 'find-colors', targetHex: 'bad' },
      }),
    ).toBe(false);
    expect(recipePaint(withOrigin.paints[0]!)).toEqual(withOrigin.paints[0]);
  });

  it('treats origin as recipe content in key and merge', () => {
    expect(recipeKey(withOrigin)).not.toBe(recipeKey(recipe));
    const merged = mergeRecipeBackup(
      [recipe],
      [{ ...withOrigin, id: 'incoming' }],
      () => 'new-id',
    );
    expect(merged).toHaveLength(2);
    expect(merged[1]?.origin).toEqual(withOrigin.origin);
    expect(merged[1]?.paints[0]?.paintId).toBe(withOrigin.paints[0]?.paintId);
    // Same content including origin dedupes.
    expect(
      mergeRecipeBackup([withOrigin], [{ ...withOrigin, id: 'x' }], () => 'y'),
    ).toHaveLength(1);
  });
});

describe('recipe piece size', () => {
  const piece = {
    presetId: 'busto' as const,
    heightCm: 10,
    areaCm2: 200,
    coats: 2,
    coverageCm2PerDrop: 6,
    wastePercent: 20,
  };

  it('accepts a recipe with an informed piece and rejects a broken one', () => {
    expect(isSavedRecipe({ ...recipe, piece })).toBe(true);
    expect(isSavedRecipe({ ...recipe, piece: { ...piece, areaCm2: 0 } })).toBe(
      false,
    );
    // Older recipes without the field stay valid.
    expect(isSavedRecipe(recipe)).toBe(true);
  });

  it('treats the piece as recipe content in key and merge', () => {
    expect(recipeKey({ ...recipe, piece })).not.toBe(recipeKey(recipe));
    const merged = mergeRecipeBackup(
      [recipe],
      [{ ...recipe, id: 'incoming', piece }],
      () => 'new-id',
    );
    expect(merged).toHaveLength(2);
    expect(merged[1]?.piece).toEqual(piece);
  });
});
