import { expect, it } from 'vitest';
import { correctMix } from './correct';
import { colorDistance } from './match';

it('only suggests improvements', () => {
  const p = {
    brand: 'Test',
    name: 'White',
    code: '',
    range: '',
    hex: '#ffffff',
  };
  const result = correctMix('#555555', '#aaaaaa', 5, [p]);
  expect(result.length).toBeGreaterThan(0);
  expect(
    result.every((x) => x.distance < colorDistance('#555555', '#aaaaaa')),
  ).toBe(true);
  expect(result[0]?.additions.length).toBe(1);
});

it('does not change a color already at the target', () => {
  expect(correctMix('#555555', '#555555', 5, [])).toEqual([]);
});

it('can combine two paints when adding a second pigment notably improves the match', () => {
  const paints = [
    { brand: 'Test', name: 'White', code: 'W', range: '', hex: '#ffffff' },
    { brand: 'Test', name: 'Blue', code: 'B', range: '', hex: '#2060c0' },
    { brand: 'Test', name: 'Yellow', code: 'Y', range: '', hex: '#f0d020' },
  ];
  const result = correctMix('#204888', '#8cd080', 4, paints);
  expect(result.some((entry) => entry.additions.length === 2)).toBe(true);
});

it('suggests drop additions to shift distant hues such as green toward pink', () => {
  const paints = [
    { brand: 'Test', name: 'White', code: 'W', range: '', hex: '#ffffff' },
    { brand: 'Test', name: 'Magenta', code: 'M', range: '', hex: '#d83878' },
    { brand: 'Test', name: 'Red', code: 'R', range: '', hex: '#c02830' },
    { brand: 'Test', name: 'Pink', code: 'P', range: '', hex: '#f49ac1' },
  ];
  const result = correctMix('#3b6e45', '#f49ac1', 5, paints);
  expect(result.length).toBeGreaterThan(0);
  expect(result[0]!.distance).toBeLessThan(20);
  expect(result[0]!.added).toBeGreaterThan(5);
});

it('never suggests prohibited products and enriches suggestions', () => {
  const paints = [
    {
      brand: 'Test',
      name: 'Cleaner',
      code: '',
      range: 'Premium Airbrush Color',
      hex: '#ffffff',
    },
    {
      brand: 'Test',
      name: 'Gloss Varnish',
      code: '',
      range: 'Arte Deco',
      hex: '#ffffff',
    },
    {
      brand: 'Test',
      name: 'White Primer',
      code: '',
      range: 'Surface Primer',
      hex: '#ffffff',
    },
    {
      brand: 'Test',
      name: 'Silver',
      code: '',
      range: 'Metal Color',
      hex: '#c0c0c0',
    },
    { brand: 'Test', name: 'White', code: 'W', range: 'Base', hex: '#f5f5f5' },
    { brand: 'Test', name: 'Black', code: 'B', range: 'Base', hex: '#181818' },
  ];
  const result = correctMix('#555555', '#d8d8d8', 5, paints);
  expect(result.length).toBeGreaterThan(0);
  for (const suggestion of result) {
    for (const addition of suggestion.additions) {
      expect(['White', 'Black']).toContain(addition.paint.name);
    }
    expect(suggestion.confidence).toBeDefined();
    expect(suggestion.errorDirection.lightness).toBeDefined();
    expect(suggestion.physicalRisk).toBe('low');
    expect(suggestion.score).toBeGreaterThanOrEqual(suggestion.distance);
  }
  // Distinct addition sets, ordered by score.
  const sets = result.map((suggestion) =>
    suggestion.additions
      .map((item) => item.paint.name)
      .sort()
      .join('+'),
  );
  expect(new Set(sets).size).toBe(sets.length);
  const scores = result.map((suggestion) => suggestion.score);
  expect(scores).toEqual([...scores].sort((a, b) => a - b));
});

it('returns nothing when only prohibited products could help', () => {
  const paints = [
    {
      brand: 'Test',
      name: 'Cleaner',
      code: '',
      range: 'Premium Airbrush Color',
      hex: '#ffffff',
    },
  ];
  expect(correctMix('#555555', '#ffffff', 5, paints)).toEqual([]);
});
