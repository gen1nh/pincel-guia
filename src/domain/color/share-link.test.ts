import { describe, expect, it } from 'vitest';
import {
  celShareMatchesDraft,
  decodeCelShareParam,
  decodeMixShareParam,
  encodeCelShareParam,
  encodeMixShareParam,
  mixFormulasEqual,
  ShareLinkError,
} from './share-link';
import { mixPigments } from './spectral-mix';
import type { RecipeFormula } from './saved-recipe';

describe('share-link codec', () => {
  it('round-trips a mix formula with Portuguese names, dilution and primer cleanly', () => {
    const formula: RecipeFormula = {
      paints: [
        {
          name: 'Vermelho Escarlate',
          brand: 'Acrilex',
          hex: '#b82d32',
          drops: 4,
          tintingStrength: 1.4,
        },
        {
          name: 'Preto Fosco',
          brand: 'Vallejo',
          hex: '#1c1d21',
          drops: 1,
        },
      ],
      thinner: 2,
      preparation: { application: 'airbrush', diluent: 'airbrush-thinner' },
      primer: { hex: '#151515', layers: 2, tested: true },
      hex: '#922227',
    };

    const param = encodeMixShareParam(formula);
    expect(param.length).toBeLessThan(320);

    const decoded = decodeMixShareParam(param);
    expect(decoded).toBeDefined();
    expect(decoded?.paints).toHaveLength(2);
    expect(decoded?.paints[0]?.name).toBe('Vermelho Escarlate');
    expect(decoded?.paints[0]?.drops).toBe(4);
    expect(decoded?.paints[0]?.tintingStrength).toBe(1.4);
    expect(decoded?.thinner).toBe(2);
    expect(decoded?.preparation).toEqual(formula.preparation);
    expect(decoded?.primer).toEqual(formula.primer);
  });

  it('rejects malformed or oversized mix share params', () => {
    expect(decodeMixShareParam('')).toBeUndefined();
    expect(decodeMixShareParam('not-valid-base64!!!')).toBeUndefined();
    expect(decodeMixShareParam('a'.repeat(2000))).toBeUndefined();
  });

  it('round-trips Cel shading region tones and rejects corrupt tones', () => {
    const encoded = encodeCelShareParam({
      mode: '3d',
      modelId: 'marble',
      region: 'hair',
      regions: {
        hair: {
          hex: '#3b82f6',
          name: 'Azul Cobalto',
          brand: 'Acrilex',
          contrast: 0.9,
          temperature: 0.35,
        },
      },
    });
    const decoded = decodeCelShareParam(encoded);
    expect(decoded).toEqual({
      mode: '3d',
      modelId: 'marble',
      region: 'hair',
      regions: {
        hair: {
          hex: '#3b82f6',
          name: 'Azul Cobalto',
          brand: 'Acrilex',
          contrast: 0.9,
          temperature: 0.35,
        },
      },
    });
    expect(decodeCelShareParam('bad')).toBeUndefined();
  });

  it('compara mistura do link com rascunho para pedir confirmação', () => {
    const draft: RecipeFormula = {
      paints: [{ name: 'Local', brand: 'Teste', hex: '#000000', drops: 9 }],
      thinner: 0,
      hex: '#000000',
    };
    expect(mixFormulasEqual(draft, { ...draft, hex: '#111111' })).toBe(true);
    expect(
      mixFormulasEqual(draft, {
        ...draft,
        paints: [{ ...draft.paints[0]!, drops: 1 }],
      }),
    ).toBe(false);
    expect(mixFormulasEqual(draft, { ...draft, thinner: 2 })).toBe(false);
  });

  it('compara tons do link com rascunho cel salvo', () => {
    const share = {
      regions: {
        hair: { hex: '#3b82f6', contrast: 0.9, temperature: 0.35 },
      },
    };
    expect(
      celShareMatchesDraft(share, {
        hair: {
          paint: { hex: '#3B82F6' },
          contrast: 0.9,
          temperature: 0.35,
        },
      }),
    ).toBe(true);
    expect(
      celShareMatchesDraft(share, {
        hair: {
          paint: { hex: '#000000' },
          contrast: 0.9,
          temperature: 0.35,
        },
      }),
    ).toBe(false);
    expect(celShareMatchesDraft(share, {})).toBe(false);
  });
});

describe('share-link encode validation and preservation', () => {
  const basePaint = {
    name: 'Vermelho',
    brand: 'Acrilex',
    hex: '#b82d32',
    drops: 2,
  };

  it('preserves code, range, paint id, origin and result hex', () => {
    const formula: RecipeFormula = {
      paints: [
        {
          ...basePaint,
          code: '507',
          range: 'Acrilex Paints',
          paintId:
            'paint:["Acrilex","Acrilex Paints","507","Vermelho","#b82d32"]',
        },
        {
          name: 'Preto',
          brand: 'Vallejo',
          hex: '#1c1d21',
          drops: 1,
          code: '70.950',
          range: 'Model Color',
        },
      ],
      thinner: 0,
      hex: '#7a2027',
      origin: {
        source: 'find-colors',
        path: 'mix-owned',
        targetHex: '#802028',
        distance: 3.2,
        confidence: 'good',
        testFeedback: 'darker',
        observedHex: '#8a2830',
      },
    };
    const decoded = decodeMixShareParam(encodeMixShareParam(formula));
    expect(decoded?.hex).toBe('#7a2027');
    expect(decoded?.paints[0]).toMatchObject({
      code: '507',
      range: 'Acrilex Paints',
      paintId: formula.paints[0]?.paintId,
    });
    expect(decoded?.paints[1]).toMatchObject({
      code: '70.950',
      range: 'Model Color',
    });
    expect(decoded?.origin).toEqual(formula.origin);
  });

  it('rebuilds the result hex from the real mixture for legacy payloads', () => {
    const legacy = Buffer.from(
      JSON.stringify({
        p: [
          ['#ff0000', 3, 'Red', 'Test'],
          ['#0000ff', 1, 'Blue', 'Test'],
        ],
      }),
      'utf8',
    )
      .toString('base64')
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '');
    const decoded = decodeMixShareParam(legacy);
    expect(decoded?.hex).toBe(
      mixPigments([
        { hex: '#ff0000', drops: 3 },
        { hex: '#0000ff', drops: 1 },
      ]),
    );
    expect(decoded?.hex).not.toBe('#ff0000');
  });

  it('throws a typed error instead of emitting an invalid link', () => {
    const tooMany: RecipeFormula = {
      paints: Array.from({ length: 17 }, (_, i) => ({
        ...basePaint,
        name: `Paint ${i}`,
      })),
      thinner: 0,
      hex: '#b82d32',
    };
    expect(() => encodeMixShareParam(tooMany)).toThrowError(ShareLinkError);
    try {
      encodeMixShareParam(tooMany);
    } catch (error) {
      expect((error as ShareLinkError).code).toBe('too-many-paints');
    }

    const longName: RecipeFormula = {
      paints: [{ ...basePaint, name: 'x'.repeat(81) }],
      thinner: 0,
      hex: '#b82d32',
    };
    try {
      encodeMixShareParam(longName);
      expect.unreachable();
    } catch (error) {
      expect((error as ShareLinkError).code).toBe('field-too-long');
    }

    const oversized: RecipeFormula = {
      paints: Array.from({ length: 16 }, (_, i) => ({
        name: `Paint ${i} ${'n'.repeat(70)}`,
        brand: 'b'.repeat(55),
        hex: '#b82d32',
        drops: 2,
        code: 'c'.repeat(38),
        range: 'r'.repeat(75),
      })),
      thinner: 0,
      hex: '#b82d32',
    };
    try {
      encodeMixShareParam(oversized);
      expect.unreachable();
    } catch (error) {
      expect((error as ShareLinkError).code).toBe('too-large');
    }

    expect(() =>
      encodeMixShareParam({ paints: [], thinner: 0, hex: '#000000' }),
    ).toThrowError(ShareLinkError);
  });

  it('validates cel share limits on encode too', () => {
    expect(() =>
      encodeCelShareParam({
        regions: { hair: { hex: '#3b82f6', contrast: 3, temperature: 0 } },
      }),
    ).toThrowError(ShareLinkError);
    expect(() =>
      encodeCelShareParam({
        regions: { hair: { hex: 'bad', contrast: 1, temperature: 0 } },
      }),
    ).toThrowError(ShareLinkError);
    expect(() =>
      encodeCelShareParam({
        regions: Object.fromEntries(
          Array.from({ length: 33 }, (_, i) => [
            `region-${i}`,
            { hex: '#3b82f6', contrast: 1, temperature: 0 },
          ]),
        ),
      }),
    ).toThrowError(ShareLinkError);
    expect(() => encodeCelShareParam({ regions: {} })).toThrowError(
      ShareLinkError,
    );
  });
});
