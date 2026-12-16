import { describe, expect, it } from 'vitest';
import {
  calculateBatchQuote,
  computeBudgetQuote,
  materialCost,
  parseBudgetNumber,
  roundCents,
  type BudgetDraftInput,
} from './quote';
import { formatUnitBreakdown } from '../../features/material-costs/quote-template';

const formatBrl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;

describe('materialCost and batch quote rounding', () => {
  it('computes fractional unit cost safely and rejects invalid inputs', () => {
    expect(materialCost(1, 1000, 1)).toBeCloseTo(0.001, 6);
    expect(materialCost(1.005, 1, 1)).toBeCloseTo(1.005, 6);
    expect(materialCost(-1, 100, 1)).toBeUndefined();
    expect(materialCost(10, 0, 1)).toBeUndefined();
  });

  it('rounds half-up consistently and keeps cost + margin equal to sale price', () => {
    expect(roundCents(1.005)).toBe(1.01);
    expect(roundCents(0.001)).toBe(0);

    const zeroMargin = calculateBatchQuote(1.005, 0, 0, 0);
    expect(zeroMargin.productionCost).toBe(1.01);
    expect(zeroMargin.sale).toBe(1.01);
    expect(zeroMargin.feeAndMarginAmount).toBe(0);

    const withMargin = calculateBatchQuote(1.005, 2.33, 5, 15);
    expect(
      roundCents(withMargin.productionCost + withMargin.feeAndMarginAmount),
    ).toBe(withMargin.sale);
  });

  it('clarifies non-divisible unit rounding instead of claiming mismatched multiplication', () => {
    const exact = formatUnitBreakdown(2, 10, formatBrl);
    expect(exact.summaryLine).toBe('2 × R$ 5,00 por unidade');

    const uneven = formatUnitBreakdown(3, 10, formatBrl);
    expect(uneven.unitFormatted).toBe('~R$ 3,33');
    expect(uneven.summaryLine).toContain('3 un. = R$ 10,00');
  });
});

describe('computeBudgetQuote (single pricing source)', () => {
  const draft = (patch: Partial<BudgetDraftInput> = {}): BudgetDraftInput => ({
    batch: '2',
    materials: [
      { price: '100', packageSize: '1000', used: '250', includeInQuote: true },
    ],
    proposal: {
      laborHours: '2',
      hourlyRate: '50',
      packaging: '',
      shipping: '',
      overhead: '',
      fee: '10',
      margin: '10',
    },
    ...patch,
  });

  it('screen numbers and resolved price come from the same computation', () => {
    const quote = computeBudgetQuote(draft());
    expect(quote.materialsTotal).toBe(25);
    expect(quote.laborAndExtras).toBe(100);
    expect(quote.productionCost).toBe(125);
    expect(quote.sale).toBe(156.25);
    expect(quote.valid).toBe(true);
    expect(quote.resolved).toEqual({
      pieces: 2,
      total: 156.25,
      source: 'live',
    });
  });

  it('parses pt-BR amounts and rejects incomplete included materials', () => {
    expect(parseBudgetNumber('1.234,56')).toBe(1234.56);
    expect(parseBudgetNumber('abc')).toBeNaN();
    const quote = computeBudgetQuote(
      draft({
        materials: [
          { price: '', packageSize: '1000', used: '10', includeInQuote: true },
        ],
      }),
    );
    expect(quote.complete).toBe(false);
    expect(quote.valid).toBe(false);
    expect(quote.resolved).toBeUndefined();
  });

  it('saved fallback only without current costs, never over incomplete ones', () => {
    const empty = draft({
      materials: [],
      proposal: {
        laborHours: '',
        hourlyRate: '',
        packaging: '',
        shipping: '',
        overhead: '',
        fee: '',
        margin: '',
      },
      prepared: { pieces: 3, total: 90 },
    });
    expect(computeBudgetQuote(empty).resolved).toEqual({
      pieces: 3,
      total: 90,
      source: 'saved',
    });
    const withCosts = { ...empty, materials: draft().materials };
    expect(computeBudgetQuote(withCosts).resolved?.source).toBe('live');
    const incomplete = draft({
      materials: [{ price: '10', packageSize: '', used: '' }],
      prepared: { pieces: 3, total: 90 },
    });
    expect(computeBudgetQuote(incomplete).resolved).toBeUndefined();
  });

  it('fee + margin at 100% is excessive and invalid', () => {
    const quote = computeBudgetQuote(
      draft({
        proposal: { ...draft().proposal, fee: '60', margin: '40' },
      }),
    );
    expect(quote.excessiveMarginOrFee).toBe(true);
    expect(quote.valid).toBe(false);
  });
});
