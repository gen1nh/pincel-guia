import { describe, expect, it } from 'vitest';
import type { CatalogPaint } from '../../domain/color/catalog';
import {
  adjustTarget,
  calculatePaint,
  closenessKeyFor,
  confidenceFromDistance,
  distinctRecipes,
  domainFeedback,
  errorDirectionFor,
  normalizeHexParam,
  normalizeRecipe,
  physicalInfo,
  scaleDrops,
  simplifiedParts,
  type FeedbackCalculationResult,
  type MixRecipeResult,
  type UnlockResult,
} from './paint-calculation';

const paint = (
  name: string,
  hex: string,
  range = 'Model Color',
): CatalogPaint => ({ brand: 'Test', name, code: name, range, hex });

describe('reference paint calculation adapter', () => {
  it('normalizes ?cor= params and rejects junk', () => {
    expect(normalizeHexParam('D46B26')).toBe('#d46b26');
    expect(normalizeHexParam('#00ff00')).toBe('#00ff00');
    expect(normalizeHexParam('red')).toBeUndefined();
    expect(normalizeHexParam(null)).toBeUndefined();
  });

  it('labels confidence and closeness without claiming exactness', () => {
    expect(confidenceFromDistance(2)).toBe('good');
    expect(confidenceFromDistance(8)).toBe('approximation');
    expect(confidenceFromDistance(20)).toBe('far');
    expect(closenessKeyFor(2)).toBe('veryClose');
    expect(closenessKeyFor(20)).toBe('far');
  });

  it('describes the error direction as translatable keys', () => {
    expect(errorDirectionFor('#404040', '#c0c0c0')).toContain('lighter');
    expect(errorDirectionFor('#c0c0c0', '#404040')).toContain('darker');
    expect(errorDirectionFor('#808080', '#808080')).toEqual(['close']);
  });

  it('flags non-mixable physical types', () => {
    expect(physicalInfo(paint('Gloss Varnish', '#ffffff')).mixable).toBe(false);
    expect(physicalInfo(paint('Red', '#b82d32')).mixable).toBe(true);
    expect(
      physicalInfo(paint('Silver', '#c0c0c0', 'Metal Color')).metallic,
    ).toBe(true);
  });

  it('normalizes recipes with confidence, reachability and risk', () => {
    const recipe = normalizeRecipe(
      {
        ingredients: [
          { paint: paint('Gloss Varnish', '#ffffff'), drops: 1 },
          { paint: paint('Red', '#b82d32'), drops: 2 },
        ],
        hex: '#d46b26',
        distance: 18,
      },
      '#d46b26',
    );
    expect(recipe.confidence).toBe('far');
    expect(recipe.reachable).toBe(false);
    expect(recipe.totalDrops).toBe(3);
    expect(recipe.physicalRisk).toBe(true);
  });

  it('keeps only distinct alternatives', () => {
    const base = normalizeRecipe(
      {
        ingredients: [
          { paint: paint('Red', '#b82d32'), drops: 1 },
          { paint: paint('Blue', '#2a579a'), drops: 1 },
        ],
        hex: '#6b3a6b',
        distance: 6,
      },
      '#6b3a6b',
    );
    const duplicate = { ...base, distance: 7, score: 7 };
    expect(distinctRecipes([duplicate, base])).toHaveLength(1);
  });

  it('scales drops and simplifies parts for the dry test', () => {
    expect(scaleDrops(3, 2)).toBe(6);
    expect(scaleDrops(1, 0.5)).toBe(1);
    expect(simplifiedParts([2, 4, 6])).toEqual([1, 2, 3]);
  });

  it('maps feedback to domain values and adjusts the target', () => {
    expect(domainFeedback('moreVivid')).toBe('vivid');
    expect(domainFeedback('lessSaturated')).toBe('muted');
    expect(adjustTarget('#808080', 'lighter')).not.toBe('#808080');
    expect(adjustTarget('#808080', 'darker')).not.toBe('#808080');
    expect(adjustTarget('#b82d32', 'lessSaturated')).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('solves selected mixes of up to 4 paints', () => {
    const result = calculatePaint({
      type: 'mix',
      target: '#d46b26',
      paints: [
        paint('Red', '#b82d32'),
        paint('Yellow', '#e8b93b'),
        paint('White', '#f2efe9'),
        paint('Black', '#1d1e22'),
      ],
      selected: true,
      advanced: true,
    }) as MixRecipeResult[];
    expect(result.length).toBeGreaterThan(0);
    expect(result[0]!.confidence).toBeDefined();
    expect(result[0]!.ingredients.length).toBeGreaterThanOrEqual(2);
    expect(result[0]!.ingredients.length).toBeLessThanOrEqual(4);
  });

  it('recalculates feedback with the same paints', () => {
    const result = calculatePaint({
      type: 'feedback',
      target: '#d46b26',
      paints: [paint('Red', '#b82d32'), paint('Yellow', '#e8b93b')],
      feedback: 'lighter',
    }) as FeedbackCalculationResult;
    expect(result.adjustedTarget).toMatch(/^#[0-9a-f]{6}$/);
    expect(result.recipes.length).toBeGreaterThan(0);
  });

  it('finds an unlocking paint from the catalog', () => {
    const result = calculatePaint({
      type: 'unlock',
      target: '#2a579a',
      owned: [paint('Red', '#b82d32'), paint('Yellow', '#e8b93b')],
      catalog: [
        paint('Blue', '#2a579a'),
        paint('Green', '#3b6e45'),
        paint('White', '#f2efe9'),
      ],
      currentDistance: 30,
    }) as UnlockResult | null;
    expect(result).not.toBeNull();
    expect(result?.paint.name).toBeTruthy();
  });
});
