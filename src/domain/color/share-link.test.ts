import { describe, expect, it } from 'vitest';
import {
  celShareMatchesDraft,
  decodeCelShareParam,
  decodeMixShareParam,
  encodeCelShareParam,
  encodeMixShareParam,
  mixFormulasEqual,
} from './share-link';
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
