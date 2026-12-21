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

import {
  canonicalBudgetNumber,
  convertUsedToPackageUnit,
} from './quote';
import {
  defaultServiceLevels,
  emptyBudgetWork,
  type BudgetStage,
} from './model';

describe('configurable budget flow', () => {
  const proposal = {
    laborHours: '',
    hourlyRate: '',
    packaging: '',
    shipping: '',
    overhead: '',
    fee: '',
    margin: '',
  };
  const stage = (patch: Partial<BudgetStage>): BudgetStage => ({
    id: patch.id ?? 'stage',
    kind: 'painting',
    label: '',
    enabled: true,
    basis: 'piece',
    billing: 'hourly',
    rateKind: 'painting',
    hours: '1',
    rate: '50',
    fixed: '',
    levelRank: 50,
    ...patch,
  });

  it('multiplies only per-piece materials and stages', () => {
    const quote = computeBudgetQuote({
      batch: '5',
      materials: [
        {
          price: '100',
          packageSize: '1000',
          used: '100',
          active: true,
          basis: 'piece',
          role: 'printing',
          unit: 'mL',
          usedUnit: 'mL',
          levelRank: 10,
        },
      ],
      proposal,
      stages: [stage({})],
      work: { ...emptyBudgetWork, selectedLevelRank: 50 },
      levels: defaultServiceLevels,
    });
    expect(quote.materialsTotal).toBe(50);
    expect(quote.stagesTotal).toBe(250);
    expect(quote.sale).toBe(300);
    expect(quote.packages.find((item) => item.levelId === 'with-supports')?.total).toBe(50);
    expect(quote.packages.find((item) => item.levelId === 'paint-simple')?.total).toBe(300);
  });

  it('keeps canonical numbers unambiguous and converts resin by density', () => {
    expect(canonicalBudgetNumber(1234)).toBe('1234');
    expect(parseBudgetNumber(canonicalBudgetNumber(1234))).toBe(1234);
    expect(convertUsedToPackageUnit(110, 'g', 'mL', 1.1)).toBeCloseTo(100);
    expect(convertUsedToPackageUnit(100, 'mL', 'g', 1.1)).toBeCloseTo(110);
    expect(convertUsedToPackageUnit(100, 'mL', 'g', 0)).toBeNaN();
  });

  it('separates shipping, channel fixed fee, minimum, deposit and failure base', () => {
    const quote = computeBudgetQuote({
      batch: '1',
      materials: [
        {
          price: '100',
          packageSize: '1000',
          used: '100',
          active: true,
          basis: 'job',
          role: 'printing',
          unit: 'mL',
          usedUnit: 'mL',
          levelRank: 10,
        },
      ],
      proposal,
      stages: [
        stage({
          id: 'print',
          kind: 'printing',
          rateKind: 'machine',
          basis: 'job',
          hours: '2',
          rate: '10',
          levelRank: 10,
        }),
        stage({ id: 'paint', basis: 'job', hours: '1', rate: '70' }),
      ],
      work: {
        ...emptyBudgetWork,
        selectedLevelRank: 50,
        failurePercent: '10',
        shippingMode: 'separate',
        shipping: '30',
        channelPercent: '10',
        channelFixed: '5',
        margin: '10',
        minimum: '200',
        depositEnabled: true,
        depositPercent: '50',
      },
    });
    // Failure base is resin 10 + machine 20, not painting.
    expect(quote.failureReserve).toBe(3);
    expect(quote.productionCost).toBe(103);
    expect(quote.shippingCharge).toBe(30);
    expect(quote.sale).toBe(200);
    expect(quote.minimumAdjustment).toBeGreaterThan(0);
    expect(quote.depositAmount).toBe(100);
    expect(quote.balanceAmount).toBe(100);
    expect(quote.warnings).toContain('minimum-applied');
  });

  it('supports paint-only quotes and reports invalid active stages', () => {
    const valid = computeBudgetQuote({
      batch: '1',
      materials: [],
      proposal,
      stages: [stage({ basis: 'job' })],
      work: { ...emptyBudgetWork, selectedLevelRank: 50 },
    });
    expect(valid.valid).toBe(true);
    expect(valid.sale).toBe(50);

    const invalid = computeBudgetQuote({
      batch: '1',
      materials: [],
      proposal,
      stages: [stage({ basis: 'job', rate: '' })],
      work: { ...emptyBudgetWork, selectedLevelRank: 50 },
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.invalidFields).toContain('stage:stage:rate');
  });

  it('warns on duplicate packaging and compares planned with actual', () => {
    const quote = computeBudgetQuote({
      batch: '1',
      materials: [
        {
          price: '10',
          packageSize: '1',
          used: '1',
          active: true,
          role: 'packaging',
          unit: 'un.',
          usedUnit: 'un.',
        },
      ],
      proposal,
      stages: [stage({ basis: 'job' })],
      work: {
        ...emptyBudgetWork,
        selectedLevelRank: 50,
        packagingMode: 'separate',
        packaging: '8',
      },
      actuals: {
        materials: '',
        stages: '',
        extras: '',
        shipping: '',
        totalCost: '70',
        hours: '2',
      },
    });
    expect(quote.warnings).toContain('packaging-duplicate');
    expect(quote.materialsTotal).toBe(0);
    expect(quote.actual.entered).toBe(true);
    expect(quote.actual.variance).toBe(12);
  });
});
