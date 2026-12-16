/**
 * Budget pricing rules — the single owner of every price calculation.
 *
 * The component used to compute the quote twice (once for the screen,
 * once in `quoteFromDraft` for the saved draft) and the two copies had
 * to be kept in sync by hand. Both now call `computeBudgetQuote` with
 * the same draft shape; the UI only formats what this returns.
 *
 * Inputs are the raw strings the user typed (pt-BR decimal comma
 * accepted); parsing lives here too so screen and draft agree on what
 * counts as a number.
 */

export type BudgetMaterialInput = {
  price: string;
  packageSize: string;
  used: string;
  includeInQuote?: boolean;
};

export type BudgetProposalInput = {
  laborHours: string;
  hourlyRate: string;
  packaging: string;
  shipping: string;
  overhead: string;
  fee: string;
  margin: string;
};

export type BudgetDraftInput = {
  batch: string;
  materials: readonly BudgetMaterialInput[];
  proposal: BudgetProposalInput;
  prepared?: { pieces: number; total: number };
};

export const budgetExpenseKeys = [
  'laborHours',
  'hourlyRate',
  'packaging',
  'shipping',
  'overhead',
  'fee',
  'margin',
] as const;

/** Parses a user-typed amount: `1.234,56`, `1234,56` or `1234.56`. */
export function parseBudgetNumber(value: string): number {
  const raw = value.trim();
  const cleaned = raw.includes(',')
    ? /^(?:\d+|\d{1,3}(?:\.\d{3})+)?[,]\d*$/.test(raw)
      ? raw.replaceAll('.', '').replace(',', '.')
      : ''
    : raw;
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(cleaned) ? Number(cleaned) : NaN;
}

export function materialCost(price: number, packageSize: number, used: number) {
  if (
    !Number.isFinite(price) ||
    price < 0 ||
    !Number.isFinite(packageSize) ||
    packageSize <= 0 ||
    !Number.isFinite(used) ||
    used < 0
  )
    return undefined;
  const cost = (used / packageSize) * price;
  return Number.isFinite(cost) ? cost : undefined;
}

export function roundCents(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Math.sign(value) * 1e-9) * 100) / 100;
}

export function calculateBatchQuote(
  materialsTotal: number,
  laborAndExtras: number,
  feePercent: number,
  marginPercent: number,
) {
  const productionCost = roundCents(materialsTotal + laborAndExtras);
  const divisor = 1 - (feePercent + marginPercent) / 100;
  const sale = divisor > 0 ? roundCents(productionCost / divisor) : 0;
  const feeAndMarginAmount =
    divisor > 0 && sale > 0
      ? Math.max(0, roundCents(sale - productionCost))
      : 0;
  return { productionCost, sale, feeAndMarginAmount };
}

export type BudgetQuote = {
  /** Per-material cost in input order; undefined when incomplete. */
  materialCosts: readonly (number | undefined)[];
  pieces: number;
  validPieces: boolean;
  /** Every included material has a computable cost. */
  complete: boolean;
  includedCount: number;
  materialsTotal: number;
  laborAndExtras: number;
  expenses: {
    hours: number;
    rate: number;
    packaging: number;
    shipping: number;
    overhead: number;
    fee: number;
    margin: number;
  };
  productionCost: number;
  sale: number;
  feeAndMarginAmount: number;
  excessiveMarginOrFee: boolean;
  /** The live costs close a valid sale price. */
  valid: boolean;
  /**
   * The price to show/archive: the live sale price when valid, else the
   * saved `prepared` fallback — but only when there are no current costs
   * at all (legacy draft or reopened proposal). Current-but-incomplete
   * costs never fall back to an old total.
   */
  resolved?: { pieces: number; total: number; source: 'live' | 'saved' };
};

export function computeBudgetQuote(draft: BudgetDraftInput): BudgetQuote {
  const pieces = parseBudgetNumber(draft.batch);
  const materialCosts = draft.materials.map((item) =>
    materialCost(
      parseBudgetNumber(item.price),
      parseBudgetNumber(item.packageSize),
      parseBudgetNumber(item.used),
    ),
  );
  const included = draft.materials.filter(
    (item) =>
      item.includeInQuote ||
      [item.price, item.packageSize, item.used].some((value) => value.trim()),
  );
  const complete = draft.materials.every(
    (item, index) =>
      !included.includes(item) || materialCosts[index] !== undefined,
  );
  const validPieces = Number.isSafeInteger(pieces) && pieces >= 1;
  const materialsTotal = materialCosts.reduce<number>(
    (sum, cost) => sum + (cost ?? 0),
    0,
  );
  const expenseValues = budgetExpenseKeys.map((key) =>
    draft.proposal[key].trim() ? parseBudgetNumber(draft.proposal[key]) : 0,
  );
  const [
    hours = 0,
    rate = 0,
    packaging = 0,
    shipping = 0,
    overhead = 0,
    fee = 0,
    margin = 0,
  ] = expenseValues;
  const laborAndExtras = hours * rate + packaging + shipping + overhead;
  const rawProductionCost = materialsTotal + laborAndExtras;
  const { productionCost, sale, feeAndMarginAmount } = calculateBatchQuote(
    materialsTotal,
    laborAndExtras,
    fee,
    margin,
  );
  const excessiveMarginOrFee = fee + margin >= 100;
  const valid =
    validPieces &&
    complete &&
    expenseValues.every((value) => Number.isFinite(value) && value >= 0) &&
    !excessiveMarginOrFee &&
    Number.isFinite(sale) &&
    rawProductionCost > 0;

  let resolved: BudgetQuote['resolved'];
  if (valid) {
    resolved = { pieces, total: sale, source: 'live' };
  } else {
    const hasCurrentCosts =
      draft.materials.length > 0 ||
      budgetExpenseKeys.some((key) => draft.proposal[key].trim() !== '');
    if (!hasCurrentCosts && draft.prepared && draft.prepared.total > 0) {
      resolved = {
        pieces: draft.prepared.pieces,
        total: draft.prepared.total,
        source: 'saved',
      };
    }
  }

  return {
    materialCosts,
    pieces,
    validPieces,
    complete,
    includedCount: included.length,
    materialsTotal,
    laborAndExtras,
    expenses: { hours, rate, packaging, shipping, overhead, fee, margin },
    productionCost,
    sale,
    feeAndMarginAmount: valid ? feeAndMarginAmount : 0,
    excessiveMarginOrFee,
    valid,
    resolved,
  };
}
