import { describe, expect, it } from 'vitest';
import type { CatalogPaint } from './catalog';
import {
  adjustTargetForFeedback,
  assessMix,
  closenessKey,
  colorDistance,
  colorErrorDirection,
  findUnlockPaint,
  matchPaints,
  mixSelectedPaints,
  reverseMix,
  selectMixCandidates,
} from './match';
import { hexToOklab, oklabChroma, oklabHue } from './oklab';
import { mixPigments } from './spectral-mix';

const paint = (
  name: string,
  hex: string,
  range = 'Base',
  brand = 'Test',
): CatalogPaint => ({ brand, name, code: name, range, hex });

const red = paint('Red', '#ff0000');
const yellow = paint('Yellow', '#ffff00');
const paints = [red, yellow];

describe('direct matching', () => {
  it('ranks exact digital matches first', () => {
    expect(colorDistance('#ff0000', '#ff0000')).toBe(0);
    expect(matchPaints('#ff0000', paints)[0]?.paint.name).toBe('Red');
  });

  it('may return any product type, labeled with finish and physical profile', () => {
    const cleaner = paint('Cleaner', '#ffffff', 'Premium Airbrush Color');
    const white = paint('White', '#f2f2f2');
    const [first] = matchPaints('#ffffff', [white, cleaner]);
    expect(first?.paint.name).toBe('Cleaner');
    expect(first?.physical.mixable).toBe('no');
    expect(first?.distance).toBe(0);
    expect(first?.confidence).toBe('good');
  });
});

describe('reverseMix', () => {
  it('returns bounded alternatives with confidence and error direction', () => {
    const result = reverseMix('#ff440f', paints);
    expect(result.length).toBeGreaterThanOrEqual(1);
    expect(result.length).toBeLessThanOrEqual(3);
    expect(result[0]?.ingredients).toHaveLength(2);
    expect(result[0]?.confidence).toBeDefined();
    expect(result[0]?.errorDirection.lightness).toBeDefined();
    expect(result[0]?.totalDrops).toBe(
      result[0]?.ingredients.reduce((sum, item) => sum + item.drops, 0),
    );
  });

  it('never uses prohibited products as ingredients', () => {
    const pool = [
      paint('White', '#f5f5f5'),
      paint('Black', '#1a1a1a'),
      paint('Red', '#c02830'),
      paint('Cleaner', '#ffffff', 'Premium Airbrush Color'),
      paint('Gloss Varnish', '#ffffff', 'Arte Deco'),
      paint('Acrylic thinner', '#ffffff', 'Acrylics Mini Gloss'),
      paint('White Primer', '#ffffff', 'Surface Primer'),
      paint('Base White', '#ffffff', 'Tamiya Spray'),
      paint('Silver', '#c0c0c0', 'Metal Color'),
      paint('Fluorescent Red', '#ff2038', 'Game Color'),
      paint('Clear Red', '#c61215', 'Standard (3rd Gen)'),
      paint('Red Wash', '#8a2020', 'Warpaints Wash'),
      paint('Red Contrast', '#a01818', 'Contrast'),
      paint('Speedpaint Medium', '#eeeeee', 'Speedpaint Set 2.0'),
    ];
    const results = reverseMix('#e8e0d8', pool, true);
    expect(results.length).toBeGreaterThan(0);
    const prohibited = new Set([
      'Cleaner',
      'Gloss Varnish',
      'Acrylic thinner',
      'White Primer',
      'Base White',
      'Silver',
      'Fluorescent Red',
      'Clear Red',
      'Red Wash',
      'Red Contrast',
      'Speedpaint Medium',
    ]);
    for (const result of results) {
      for (const ingredient of result.ingredients) {
        expect(prohibited.has(ingredient.paint.name)).toBe(false);
      }
      expect(result.physicalRisk).not.toBe('high');
    }
  });

  it('finds a complement that a nearest-12 cut would lose', () => {
    const baseRed = paint('Base Red', '#b03030');
    const complement = paint('Complement Green', '#2e7d4f');
    const white = paint('White', '#f2f2f2');
    const target = mixPigments([
      { hex: baseRed.hex, drops: 3 },
      { hex: complement.hex, drops: 2 },
      { hex: white.hex, drops: 2 },
    ]);
    // Thirteen saturated red/orange decoys, all nearer to the muted
    // target than the green complement.
    const decoys = [
      '#c0392b',
      '#b93a2e',
      '#c44536',
      '#a93226',
      '#cd6155',
      '#b03a2e',
      '#ca6f1e',
      '#ba4a00',
      '#d35400',
      '#a04000',
      '#cb4335',
      '#922b21',
      '#e67e22',
    ].map((hex, index) => paint(`Decoy ${index}`, hex));
    const pool = [baseRed, complement, white, ...decoys];
    const nearest = matchPaints(target, pool, pool.length);
    const complementRank = nearest.findIndex(
      (entry) => entry.paint.name === 'Complement Green',
    );
    expect(complementRank).toBeGreaterThanOrEqual(12);
    expect(
      selectMixCandidates(target, pool).some(
        (candidate) => candidate.name === 'Complement Green',
      ),
    ).toBe(true);
    const results = reverseMix(target, pool, true);
    expect(results[0]?.distance).toBeLessThan(4);
    expect(
      results[0]?.ingredients.some(
        (ingredient) => ingredient.paint.name === 'Complement Green',
      ),
    ).toBe(true);
  });

  it('reports an unreachable target as far instead of dressing it up', () => {
    const pool = [
      paint('Muted Red', '#8a4a42'),
      paint('Muted Blue', '#44506e'),
      paint('Brown', '#5e4632'),
      paint('Grey', '#7a7a7a'),
    ];
    const results = reverseMix('#00e676', pool, true);
    expect(results.length).toBeGreaterThan(0);
    expect(results[0]?.distance).toBeGreaterThan(10);
    expect(results[0]?.confidence).toBe('far');
    expect(results[0]?.reachable).toBe(false);
  });

  it('searches four-paint subsets when advanced', () => {
    const four = [
      paint('Crimson', '#b03040'),
      paint('Ochre', '#c8912e'),
      paint('Teal', '#1f6e6e'),
      paint('White', '#f2f2f2'),
    ];
    const target = mixPigments(
      four.map((entry) => ({ hex: entry.hex, drops: 2 })),
    );
    const pool = [
      ...four,
      paint('Decoy Brown', '#6e5136'),
      paint('Decoy Grey', '#808080'),
      paint('Decoy Pink', '#d88ca0'),
    ];
    const results = reverseMix(target, pool, true);
    expect(results[0]?.distance).toBeLessThan(3);
    expect(results.some((result) => result.ingredients.length === 4)).toBe(
      true,
    );
  });

  it('finds fine proportions such as 11:1', () => {
    const white = paint('White', '#ffffff');
    const black = paint('Black', '#101010');
    const target = mixPigments([
      { hex: white.hex, drops: 11 },
      { hex: black.hex, drops: 1 },
    ]);
    const results = reverseMix(target, [
      white,
      black,
      paint('Red', '#c02830'),
      paint('Blue', '#2040a0'),
    ]);
    expect(results[0]?.distance).toBeLessThan(1.5);
    const drops = results[0]!.ingredients.map((item) => item.drops);
    expect(Math.max(...drops) / Math.min(...drops)).toBeGreaterThanOrEqual(5);
  });

  it('returns distinct alternatives, not ratio variants of one pair', () => {
    const pool = [
      paint('Red', '#c02830'),
      paint('Yellow', '#e8c832'),
      paint('Blue', '#2848a8'),
      paint('White', '#f2f2f2'),
      paint('Black', '#181818'),
      paint('Green', '#2e7d4f'),
    ];
    const results = reverseMix('#7a6a4a', pool, true);
    expect(results.length).toBeGreaterThanOrEqual(2);
    const sets = results.map((result) =>
      result.ingredients
        .map((item) => item.paint.name)
        .sort()
        .join('+'),
    );
    expect(new Set(sets).size).toBe(sets.length);
  });
});

describe('mixSelectedPaints', () => {
  it('accepts 2-4 paints, tries subsets and ranks by score', () => {
    const selected = [
      paint('Red', '#c02830'),
      paint('Yellow', '#e8c832'),
      paint('Blue', '#2848a8'),
      paint('White', '#f2f2f2'),
    ];
    const target = mixPigments([
      { hex: '#c02830', drops: 2 },
      { hex: '#e8c832', drops: 1 },
    ]);
    const results = mixSelectedPaints(target, selected);
    expect(results.length).toBeGreaterThan(0);
    expect(results.length).toBeLessThanOrEqual(5);
    // The winning subset does not need all four paints.
    expect(results[0]?.ingredients.length).toBeLessThan(4);
    expect(results[0]?.distance).toBeLessThan(2);
    const scores = results.map((result) => result.score);
    expect(scores).toEqual([...scores].sort((a, b) => a - b));
    for (const result of results) {
      expect(result.ingredients.length).toBeGreaterThanOrEqual(2);
      expect(result.ingredients.length).toBeLessThanOrEqual(4);
      expect(result.ingredients.every((item) => item.drops >= 1)).toBe(true);
    }
  });

  it('drops non-mixable picks and rejects out-of-range selections', () => {
    const white = paint('White', '#ffffff');
    const black = paint('Black', '#101010');
    const varnish = paint('Gloss Varnish', '#ffffff', 'Arte Deco');
    const results = mixSelectedPaints('#808080', [white, black, varnish]);
    expect(results.length).toBeGreaterThan(0);
    expect(
      results.every((result) =>
        result.ingredients.every((item) => item.paint.name !== 'Gloss Varnish'),
      ),
    ).toBe(true);
    expect(mixSelectedPaints('#808080', [white])).toEqual([]);
    expect(
      mixSelectedPaints('#808080', [
        white,
        black,
        red,
        yellow,
        paint('Blue', '#00f'),
      ]),
    ).toEqual([]);
  });
});

describe('findUnlockPaint', () => {
  it('names the single mixable paint that unlocks the target', () => {
    const owned = [paint('Red', '#c02830'), paint('White', '#f2f2f2')];
    const catalog = [
      ...owned,
      paint('Teal', '#1f7a6d'),
      paint('Teal Varnish', '#1f7a6d', 'Arte Deco'),
      paint('Brown', '#6e5136'),
      paint('Pink', '#d88ca0'),
    ];
    const unlock = findUnlockPaint('#1f7a6d', owned, catalog);
    expect(unlock).not.toBeNull();
    expect(unlock?.paint.name).toBe('Teal');
    expect(unlock?.improvement).toBeGreaterThanOrEqual(1);
    expect(unlock?.baselineDistance).toBeGreaterThan(unlock!.distance);
    expect(
      unlock?.recipe.ingredients.some((item) => item.paint.name === 'Teal'),
    ).toBe(true);
  });

  it('returns null when nothing meaningfully improves the baseline', () => {
    const owned = [paint('Red', '#c02830'), paint('Yellow', '#e8c832')];
    const target = mixPigments([
      { hex: '#c02830', drops: 1 },
      { hex: '#e8c832', drops: 1 },
    ]);
    const catalog = [
      paint('Brown', '#6e5136'),
      paint('Grey', '#808080'),
      paint('Cleaner', target, 'Premium Airbrush Color'),
    ];
    expect(findUnlockPaint(target, owned, catalog)).toBeNull();
    expect(findUnlockPaint(target, [], catalog)).toBeNull();
  });
});

describe('assessment, error direction and feedback', () => {
  it('assesses distance, confidence and direction without exact promises', () => {
    const assessment = assessMix('#808080', '#a8a8a8');
    expect(assessment.errorDirection.lightness).toBe('lighter');
    expect(assessment.confidence).not.toBe('good');
    expect(colorErrorDirection('#a8a8a8', '#808080').lightness).toBe('darker');
    expect(colorErrorDirection('#808080', '#c02830').chroma).toBe('more-vivid');
    expect(closenessKey(1)).toBe('very-close');
    expect(closenessKey(5)).toBe('close');
    expect(closenessKey(8)).toBe('approximation');
    expect(closenessKey(20)).toBe('far');
  });

  it('moves the aim color in the requested feedback direction', () => {
    const base = '#7a6a8a';
    const lightness = (hex: string) => hexToOklab(hex)[0];
    const chroma = (hex: string) => oklabChroma(hexToOklab(hex));
    expect(lightness(adjustTargetForFeedback(base, 'lighter'))).toBeGreaterThan(
      lightness(base),
    );
    expect(lightness(adjustTargetForFeedback(base, 'darker'))).toBeLessThan(
      lightness(base),
    );
    expect(chroma(adjustTargetForFeedback(base, 'vivid'))).toBeGreaterThan(
      chroma(base),
    );
    expect(chroma(adjustTargetForFeedback(base, 'muted'))).toBeLessThan(
      chroma(base),
    );
    const green = '#3a9a4c';
    const hue = (hex: string) => oklabHue(hexToOklab(hex));
    // Warmer rotates green toward yellow-orange (lower hue angle),
    // cooler rotates it toward blue (higher hue angle).
    expect(hue(adjustTargetForFeedback(green, 'warmer'))).toBeLessThan(
      hue(green),
    );
    expect(hue(adjustTargetForFeedback(green, 'cooler'))).toBeGreaterThan(
      hue(green),
    );
    // Extremes stay valid sRGB hexes.
    expect(adjustTargetForFeedback('#ffffff', 'lighter')).toMatch(
      /^#[0-9a-f]{6}$/,
    );
    expect(adjustTargetForFeedback('#000000', 'darker')).toMatch(
      /^#[0-9a-f]{6}$/,
    );
    expect(adjustTargetForFeedback('#808080', 'warmer')).toBe('#808080');
  });
});
