import { describe, expect, it } from 'vitest';
import type { CatalogPaint } from '../domain/color/catalog';
import { isSavedRecipe } from '../domain/color/saved-recipe';
import {
  buildPaletteRecipe,
  nearestPaintsForTones,
  uniquePalettePaints,
} from './palette-actions';

const catalog: CatalogPaint[] = [
  {
    brand: 'Marca',
    name: 'Vermelho',
    code: '1',
    range: 'Base',
    hex: '#c02020',
  },
  { brand: 'Marca', name: 'Azul', code: '2', range: 'Base', hex: '#2040c0' },
];

describe('palette actions model', () => {
  it('maps each tone to its nearest catalog paint', () => {
    const nearest = nearestPaintsForTones(
      [
        { label: 'Sombra', hex: '#8a1616' },
        { label: 'Luz', hex: '#4060e0' },
      ],
      catalog,
    );
    expect(nearest.map((entry) => entry.paint.name)).toEqual([
      'Vermelho',
      'Azul',
    ]);
    expect(nearest.every((entry) => entry.distance >= 0)).toBe(true);
  });

  it('dedupes paints shared by two tones', () => {
    const nearest = nearestPaintsForTones(
      [
        { label: 'Base', hex: '#c02020' },
        { label: 'Luz', hex: '#d03030' },
      ],
      catalog,
    );
    expect(uniquePalettePaints(nearest)).toHaveLength(1);
  });

  it('builds a valid saved recipe that says it is not a mix', () => {
    const tones = ['Sombra profunda', 'Sombra', 'Base', 'Luz', 'Brilho'].map(
      (label, index) => ({
        label,
        hex: ['#400808', '#8a1616', '#c02020', '#e05040', '#f09080'][index]!,
      }),
    );
    const recipe = buildPaletteRecipe(
      '5 tons · Cabelo',
      '#c02020',
      nearestPaintsForTones(tones, catalog),
      'palette-1',
    );
    expect(isSavedRecipe(recipe)).toBe(true);
    expect(recipe.applicationNote).toContain('não misturar');
    expect(recipe.applicationNote!.length).toBeLessThanOrEqual(240);
    expect(recipe.paints[0]?.paintId).toBeTruthy();
  });

  it('returns nothing without a catalog instead of inventing paints', () => {
    expect(
      nearestPaintsForTones([{ label: 'Base', hex: '#c02020' }], []),
    ).toEqual([]);
  });
});
