import { describe, expect, it } from 'vitest';
import {
  createBudgetStage,
  emptyAtelierProfile,
  emptyBudgetWork,
} from '../../domain/budget/model';
import { computeBudgetQuote } from '../../domain/budget/quote';

const proposal = {
  laborHours: '',
  hourlyRate: '',
  packaging: '',
  shipping: '',
  overhead: '',
  fee: '',
  margin: '',
};

describe('budget level sums (frente D)', () => {
  it('a varnish stage outside the selected level does not change the total', () => {
    const painting = {
      ...createBudgetStage('painting', emptyAtelierProfile, 40),
      hours: '2',
      rate: '50',
    };
    const varnishOutside = {
      ...createBudgetStage('varnish', emptyAtelierProfile, 50),
      hours: '1',
      rate: '80',
    };
    const work = {
      ...emptyBudgetWork,
      selectedLevelId: 'paint-simple',
      selectedLevelRank: 40,
    };
    const base = computeBudgetQuote({
      batch: '1',
      materials: [],
      proposal,
      work,
      stages: [painting],
    });
    const withVarnish = computeBudgetQuote({
      batch: '1',
      materials: [],
      proposal,
      work,
      stages: [painting, varnishOutside],
    });
    expect(base.sale).toBe(100);
    expect(withVarnish.sale).toBe(base.sale);
    expect(withVarnish.stagesTotal).toBe(base.stagesTotal);
  });

  it('composition lines add up to the sale price', () => {
    const quote = computeBudgetQuote({
      batch: '1',
      materials: [
        {
          price: '100',
          packageSize: '1000',
          used: '870',
          includeInQuote: true,
        },
      ],
      proposal,
      work: {
        ...emptyBudgetWork,
        selectedLevelRank: 50,
        margin: '15',
        overhead: '15',
      },
      stages: [
        {
          ...createBudgetStage('painting', emptyAtelierProfile, 40),
          hours: '6.8',
          rate: '20',
        },
      ],
    });
    const lines =
      quote.composition.materials +
      quote.composition.stages +
      quote.composition.extras +
      quote.composition.feesTaxMargin +
      quote.composition.minimum;
    expect(Math.abs(lines - quote.sale)).toBeLessThan(0.02);
    expect(quote.productionCost).toBe(238);
  });
});
