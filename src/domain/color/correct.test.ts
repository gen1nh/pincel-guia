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

it('does not change an exact match', () => {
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

it('calculates exact drop additions to shift distant hues such as green toward pink', () => {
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
