import { describe, expect, it } from 'vitest';
import {
  calculateBatchQuote,
  materialCost,
  roundCents,
} from './material-cost';
import { formatUnitBreakdown } from './quote-template';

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
