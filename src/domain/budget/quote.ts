import {
  emptyBudgetActuals,
  emptyBudgetWork,
  type AtelierProfile,
  type BudgetActuals,
  type BudgetBasis,
  type BudgetStage,
  type BudgetWork,
  type MaterialRole,
  type ServiceLevelDefinition,
} from './model';

/**
 * Budget pricing rules — the single owner of every price calculation.
 * Materials and stages declare whether quantity/time is for the whole
 * job or each piece. Service levels are cumulative scenarios over the
 * same editable rows; no level carries a market price.
 */

export type BudgetMaterialInput = {
  price: string;
  packageSize: string;
  used: string;
  includeInQuote?: boolean;
  active?: boolean;
  basis?: BudgetBasis;
  role?: MaterialRole;
  unit?: string;
  usedUnit?: string;
  density?: string;
  levelRank?: number;
  priceEstimate?: boolean;
  sourceKey?: string;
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
  stages?: readonly BudgetStage[];
  work?: BudgetWork;
  profile?: AtelierProfile;
  levels?: readonly ServiceLevelDefinition[];
  actuals?: BudgetActuals;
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

/** Canonical app-generated number: never a thousands separator. */
export function canonicalBudgetNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  const rounded = Math.round(value * 1e9) / 1e9;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function optionalNumber(value: string | undefined): number {
  if (!value?.trim()) return 0;
  return parseBudgetNumber(value);
}

function isValidOptional(value: string | undefined, max = Infinity) {
  if (!value?.trim()) return true;
  const parsed = parseBudgetNumber(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= max;
}

const unitScale: Record<string, { dimension: string; scale: number }> = {
  g: { dimension: 'mass', scale: 1 },
  kg: { dimension: 'mass', scale: 1000 },
  mL: { dimension: 'volume', scale: 1 },
  L: { dimension: 'volume', scale: 1000 },
  'un.': { dimension: 'count', scale: 1 },
};

export function convertUsedToPackageUnit(
  used: number,
  usedUnit: string | undefined,
  packageUnit: string | undefined,
  densityGPerMl: number,
): number {
  const from = unitScale[usedUnit ?? packageUnit ?? 'un.'];
  const to = unitScale[packageUnit ?? usedUnit ?? 'un.'];
  if (!from || !to || !Number.isFinite(used)) return NaN;
  if (from.dimension === to.dimension) return (used * from.scale) / to.scale;
  if (!Number.isFinite(densityGPerMl) || densityGPerMl <= 0) return NaN;
  if (from.dimension === 'mass' && to.dimension === 'volume') {
    return used * from.scale / densityGPerMl / to.scale;
  }
  if (from.dimension === 'volume' && to.dimension === 'mass') {
    return (used * from.scale * densityGPerMl) / to.scale;
  }
  return NaN;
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

export type BudgetWarning =
  | 'estimated-price'
  | 'zero-material'
  | 'packaging-duplicate'
  | 'consumable-overhead-duplicate'
  | 'machine-consumable-duplicate'
  | 'stage-material-duplicate'
  | 'failure-without-base'
  | 'failure-high'
  | 'gross-up-high'
  | 'shipping-external'
  | 'free-shipping-applied'
  | 'minimum-applied'
  | 'no-human-time'
  | 'deposit-full';

export type BudgetPackageQuote = {
  levelId: string;
  rank: number;
  total: number;
  perPiece: number;
  valid: boolean;
};

export type BudgetQuote = {
  materialCosts: readonly (number | undefined)[];
  stageCosts: readonly (number | undefined)[];
  pieces: number;
  validPieces: boolean;
  complete: boolean;
  includedCount: number;
  activeMaterialCount: number;
  activeStageCount: number;
  materialsTotal: number;
  stagesTotal: number;
  laborAndExtras: number;
  extrasTotal: number;
  setupTotal: number;
  failureReserve: number;
  packagingTotal: number;
  overheadTotal: number;
  shippingCost: number;
  shippingCharge: number;
  urgencyTotal: number;
  humanHours: number;
  machineHours: number;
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
  serviceSale: number;
  feeAmount: number;
  taxAmount: number;
  marginAmount: number;
  feeAndMarginAmount: number;
  minimumAdjustment: number;
  depositAmount: number;
  balanceAmount: number;
  effectiveHumanHourly: number | undefined;
  marginPerHumanHour: number | undefined;
  composition: {
    materials: number;
    stages: number;
    extras: number;
    feesTaxMargin: number;
    minimum: number;
  };
  packages: BudgetPackageQuote[];
  warnings: BudgetWarning[];
  invalidFields: string[];
  excessiveMarginOrFee: boolean;
  valid: boolean;
  actual: {
    entered: boolean;
    totalCost: number;
    variance: number;
    variancePercent: number | undefined;
    hours: number;
  };
  resolved?: { pieces: number; total: number; source: 'live' | 'saved' };
};

type Scenario = Omit<BudgetQuote, 'packages' | 'resolved'>;

function legacyWork(draft: BudgetDraftInput): BudgetWork {
  if (draft.work) return draft.work;
  return {
    ...emptyBudgetWork,
    packaging: draft.proposal.packaging,
    overhead: draft.proposal.overhead,
    shippingMode: 'embedded',
    shipping: draft.proposal.shipping,
    channelPercent: draft.proposal.fee,
    margin: draft.proposal.margin,
  };
}

function legacyStages(draft: BudgetDraftInput): readonly BudgetStage[] {
  if (draft.stages) return draft.stages;
  if (!draft.proposal.laborHours.trim() && !draft.proposal.hourlyRate.trim())
    return [];
  return [
    {
      id: 'legacy-manual',
      kind: 'manual',
      label: '',
      enabled: true,
      basis: 'job',
      billing: 'hourly',
      rateKind: 'manual',
      hours: draft.proposal.laborHours,
      rate: draft.proposal.hourlyRate,
      fixed: '',
      levelRank: 0,
    },
  ];
}

function isMaterialActive(item: BudgetMaterialInput) {
  if (item.active !== undefined) return item.active;
  return Boolean(
    item.includeInQuote ||
      [item.price, item.packageSize, item.used].some((value) => value.trim()),
  );
}

function computeScenario(draft: BudgetDraftInput, selectedRank: number): Scenario {
  const work = legacyWork(draft);
  const stages = legacyStages(draft);
  const pieces = parseBudgetNumber(draft.batch);
  const validPieces = Number.isSafeInteger(pieces) && pieces >= 1;
  const multiplier = (basis: BudgetBasis | undefined) =>
    basis === 'piece' && validPieces ? pieces : 1;
  const invalidFields: string[] = [];
  const warnings = new Set<BudgetWarning>();
  if (!validPieces) invalidFields.push('pieces');

  const materialIncluded = draft.materials.map((item) => {
    if (!isMaterialActive(item) || (item.levelRank ?? 0) > selectedRank)
      return false;
    if (item.role === 'packaging' && work.packagingMode !== 'materials')
      return false;
    return true;
  });
  const materialCosts = draft.materials.map((item, index) => {
    if (!materialIncluded[index]) return undefined;
    const used = convertUsedToPackageUnit(
      parseBudgetNumber(item.used),
      item.usedUnit ?? item.unit,
      item.unit,
      optionalNumber(item.density),
    );
    const cost = materialCost(
      parseBudgetNumber(item.price),
      parseBudgetNumber(item.packageSize),
      used,
    );
    return cost === undefined
      ? undefined
      : roundCents(cost * multiplier(item.basis));
  });
  draft.materials.forEach((item, index) => {
    if (!isMaterialActive(item) || (item.levelRank ?? 0) > selectedRank) return;
    if (item.priceEstimate) warnings.add('estimated-price');
    if (item.role === 'packaging' && work.packagingMode !== 'materials') {
      warnings.add('packaging-duplicate');
      return;
    }
    if (materialCosts[index] === undefined) invalidFields.push(`material:${index}`);
    else if (materialCosts[index] === 0) warnings.add('zero-material');
  });
  const materialsTotal = roundCents(
    materialCosts.reduce<number>((sum, cost) => sum + (cost ?? 0), 0),
  );

  const stageIncluded = stages.map(
    (stage) => stage.enabled && stage.levelRank <= selectedRank,
  );
  const stageCosts = stages.map((stage, index) => {
    if (!stageIncluded[index]) return undefined;
    const raw =
      stage.billing === 'fixed'
        ? optionalNumber(stage.fixed)
        : optionalNumber(stage.hours) * optionalNumber(stage.rate);
    return Number.isFinite(raw)
      ? roundCents(raw * multiplier(stage.basis))
      : undefined;
  });
  let humanHours = 0;
  let machineHours = 0;
  stages.forEach((stage, index) => {
    if (!stageIncluded[index]) return;
    if (stage.kind === 'custom' && !stage.label.trim()) {
      invalidFields.push(`stage:${stage.id}:label`);
    }
    if (stage.billing === 'hourly') {
      const hours = optionalNumber(stage.hours);
      const rate = optionalNumber(stage.rate);
      if (!isValidOptional(stage.hours) || hours <= 0)
        invalidFields.push(`stage:${stage.id}:hours`);
      if (!isValidOptional(stage.rate) || rate <= 0)
        invalidFields.push(`stage:${stage.id}:rate`);
      const totalHours = Number.isFinite(hours) ? hours * multiplier(stage.basis) : 0;
      if (stage.rateKind === 'machine' || stage.kind === 'printing')
        machineHours += totalHours;
      else humanHours += totalHours;
    } else if (!isValidOptional(stage.fixed) || optionalNumber(stage.fixed) <= 0) {
      invalidFields.push(`stage:${stage.id}:fixed`);
    }
    if (
      stage.includesMaterial &&
      ['primer', 'varnish', 'packaging'].includes(stage.kind) &&
      draft.materials.some(
        (item, materialIndex) =>
          materialIncluded[materialIndex] &&
          ((stage.kind === 'packaging' && item.role === 'packaging') ||
            (stage.kind !== 'packaging' && item.role === 'painting')),
      )
    ) warnings.add('stage-material-duplicate');
  });
  const stagesTotal = roundCents(
    stageCosts.reduce<number>((sum, cost) => sum + (cost ?? 0), 0),
  );

  const numericWork: Array<[string, string | undefined, number?]> = [
    ['setup', work.setup],
    ['minimum', work.minimum],
    ['failurePercent', work.failurePercent, 100],
    ['packaging', work.packaging],
    ['overhead', work.overhead],
    ['shipping', work.shipping],
    ['freeShippingAbove', work.freeShippingAbove],
    ['urgencyPercent', work.urgencyPercent, 1000],
    ['urgencyFixed', work.urgencyFixed],
    ['depositPercent', work.depositPercent, 100],
    ['channelPercent', work.channelPercent, 100],
    ['channelFixed', work.channelFixed],
    ['taxPercent', work.taxPercent, 100],
    ['margin', work.margin, 100],
  ];
  for (const [field, value, max] of numericWork) {
    if (!isValidOptional(value, max)) invalidFields.push(field);
  }

  const setupTotal = roundCents(optionalNumber(work.setup) * multiplier(work.setupBasis));
  const printingMaterials = draft.materials.reduce(
    (sum, item, index) =>
      sum + (materialIncluded[index] && item.role === 'printing' ? (materialCosts[index] ?? 0) : 0),
    0,
  );
  const reprintStages = stages.reduce(
    (sum, stage, index) =>
      sum +
      (stageIncluded[index] && ['printing', 'washing'].includes(stage.kind)
        ? (stageCosts[index] ?? 0)
        : 0),
    0,
  );
  const failurePercent = optionalNumber(work.failurePercent);
  const failureBase = printingMaterials + reprintStages;
  const failureReserve = roundCents((failureBase * failurePercent) / 100);
  if (failurePercent > 0 && failureBase <= 0) warnings.add('failure-without-base');
  if (failurePercent > 50) warnings.add('failure-high');

  const packagingTotal =
    work.packagingMode === 'separate' ? roundCents(optionalNumber(work.packaging)) : 0;
  if (work.packagingMode === 'materials' && optionalNumber(work.packaging) > 0)
    warnings.add('packaging-duplicate');
  const overheadTotal = roundCents(optionalNumber(work.overhead));
  const hasConsumables = draft.materials.some(
    (item, index) => materialIncluded[index] && item.role === 'consumable',
  );
  if (hasConsumables && overheadTotal > 0)
    warnings.add('consumable-overhead-duplicate');
  if (
    hasConsumables &&
    draft.profile?.machineIncludes.consumables &&
    stages.some((stage, index) => stageIncluded[index] && stage.rateKind === 'machine')
  ) warnings.add('machine-consumable-duplicate');

  const subtotalBeforeUrgency =
    materialsTotal + stagesTotal + setupTotal + failureReserve + packagingTotal + overheadTotal;
  const urgencyTotal = work.urgencyEnabled
    ? roundCents(
        (subtotalBeforeUrgency * optionalNumber(work.urgencyPercent)) / 100 +
          optionalNumber(work.urgencyFixed),
      )
    : 0;
  if (work.urgencyEnabled && !work.urgencyPercent.trim() && !work.urgencyFixed.trim())
    invalidFields.push('urgency');
  if (
    work.depositEnabled &&
    (!work.depositPercent.trim() || optionalNumber(work.depositPercent) <= 0)
  ) invalidFields.push('depositPercent');
  if (work.depositEnabled && optionalNumber(work.depositPercent) >= 100)
    warnings.add('deposit-full');

  const channelPercent = optionalNumber(work.channelPercent);
  const taxPercent = optionalNumber(work.taxPercent);
  const marginPercent = optionalNumber(work.margin);
  const grossUpPercent = channelPercent + taxPercent + marginPercent;
  const excessiveMarginOrFee = grossUpPercent >= 100;
  if (grossUpPercent >= 80 && !excessiveMarginOrFee) warnings.add('gross-up-high');
  if (excessiveMarginOrFee) invalidFields.push('grossUp');

  const shippingCost =
    work.shippingMode === 'external' ? 0 : roundCents(optionalNumber(work.shipping));
  if (work.shippingMode === 'freeAbove' && optionalNumber(work.freeShippingAbove) <= 0)
    invalidFields.push('freeShippingAbove');
  if (work.shippingMode === 'external') warnings.add('shipping-external');

  const solveSale = (costWithoutShipping: number, shippingCharge: number) => {
    const denominator = 1 - grossUpPercent / 100;
    if (denominator <= 0) return 0;
    const shippingFeeAdjustment =
      shippingCharge > 0 && work.channelFeeOnShipping
        ? (shippingCharge * channelPercent) / 100
        : 0;
    return roundCents(
      (costWithoutShipping + optionalNumber(work.channelFixed) + shippingFeeAdjustment) /
        denominator,
    );
  };

  const costBeforeShipping = roundCents(subtotalBeforeUrgency + urgencyTotal);
  let shippingCharge = 0;
  let productionCost = costBeforeShipping;
  let serviceSale = solveSale(costBeforeShipping, 0);
  if (work.shippingMode === 'embedded') {
    productionCost = roundCents(costBeforeShipping + shippingCost);
    serviceSale = solveSale(productionCost, 0);
  } else if (work.shippingMode === 'separate') {
    shippingCharge = shippingCost;
    serviceSale = solveSale(costBeforeShipping, shippingCharge);
  } else if (work.shippingMode === 'freeAbove') {
    const threshold = optionalNumber(work.freeShippingAbove);
    if (serviceSale >= threshold && threshold > 0) {
      productionCost = roundCents(costBeforeShipping + shippingCost);
      serviceSale = solveSale(productionCost, 0);
      shippingCharge = 0;
      if (shippingCost > 0) warnings.add('free-shipping-applied');
    } else {
      shippingCharge = shippingCost;
      serviceSale = solveSale(costBeforeShipping, shippingCharge);
    }
  }

  let sale = roundCents(serviceSale + shippingCharge);
  const minimum = optionalNumber(work.minimum);
  let minimumAdjustment = 0;
  if (minimum > 0) {
    const compared = work.minimumScope === 'service' ? serviceSale : sale;
    if (compared < minimum) {
      minimumAdjustment = roundCents(minimum - compared);
      serviceSale = roundCents(serviceSale + minimumAdjustment);
      sale = roundCents(sale + minimumAdjustment);
      warnings.add('minimum-applied');
    }
  }

  const feeBase = work.channelFeeOnShipping ? sale : serviceSale;
  const feeAmount = roundCents(
    (feeBase * channelPercent) / 100 + optionalNumber(work.channelFixed),
  );
  const taxAmount = roundCents((serviceSale * taxPercent) / 100);
  const marginAmount = roundCents((serviceSale * marginPercent) / 100);
  const feeAndMarginAmount = roundCents(feeAmount + taxAmount + marginAmount);
  const extrasTotal = roundCents(
    setupTotal +
      failureReserve +
      packagingTotal +
      overheadTotal +
      urgencyTotal +
      (work.shippingMode === 'embedded' ||
      (work.shippingMode === 'freeAbove' && shippingCharge === 0)
        ? shippingCost
        : 0),
  );
  const laborAndExtras = roundCents(stagesTotal + extrasTotal);
  const activeMaterialCount = materialIncluded.filter(Boolean).length;
  const activeStageCount = stageIncluded.filter(Boolean).length;
  const complete = !invalidFields.some((field) => field.startsWith('material:'));
  const hasPricedWork =
    activeMaterialCount > 0 ||
    activeStageCount > 0 ||
    setupTotal > 0 ||
    packagingTotal > 0 ||
    overheadTotal > 0;
  const valid =
    validPieces &&
    invalidFields.length === 0 &&
    hasPricedWork &&
    productionCost > 0 &&
    sale > 0 &&
    Number.isFinite(sale);

  const machineStageCost = stages.reduce(
    (sum, stage, index) =>
      sum + (stageIncluded[index] && stage.rateKind === 'machine' ? (stageCosts[index] ?? 0) : 0),
    0,
  );
  const nonHumanCost =
    materialsTotal + machineStageCost + failureReserve + packagingTotal + overheadTotal + shippingCost;
  const contribution = sale - feeAmount - taxAmount - nonHumanCost;
  if (valid && humanHours <= 0) warnings.add('no-human-time');

  const actuals = draft.actuals ?? emptyBudgetActuals;
  const actualParts =
    optionalNumber(actuals.materials) +
    optionalNumber(actuals.stages) +
    optionalNumber(actuals.extras) +
    optionalNumber(actuals.shipping);
  const actualTotal = actuals.totalCost.trim() ? optionalNumber(actuals.totalCost) : actualParts;
  const actualEntered = [
    actuals.materials,
    actuals.stages,
    actuals.extras,
    actuals.shipping,
    actuals.totalCost,
    actuals.hours,
  ].some((value) => value.trim());
  const actualHours =
    optionalNumber(actuals.hours) +
    stages.reduce(
      (sum, stage) =>
        sum + (stage.enabled ? optionalNumber(stage.actualHours) * multiplier(stage.basis) : 0),
      0,
    );

  return {
    materialCosts,
    stageCosts,
    pieces,
    validPieces,
    complete,
    includedCount: activeMaterialCount,
    activeMaterialCount,
    activeStageCount,
    materialsTotal,
    stagesTotal,
    laborAndExtras,
    extrasTotal,
    setupTotal,
    failureReserve,
    packagingTotal,
    overheadTotal,
    shippingCost,
    shippingCharge,
    urgencyTotal,
    humanHours: roundCents(humanHours * 100) / 100,
    machineHours: roundCents(machineHours * 100) / 100,
    expenses: {
      hours: humanHours + machineHours,
      rate: 0,
      packaging: packagingTotal,
      shipping: shippingCost,
      overhead: overheadTotal,
      fee: channelPercent,
      margin: marginPercent,
    },
    productionCost,
    sale,
    serviceSale,
    feeAmount,
    taxAmount,
    marginAmount,
    feeAndMarginAmount,
    minimumAdjustment,
    depositAmount: work.depositEnabled
      ? roundCents((sale * optionalNumber(work.depositPercent)) / 100)
      : 0,
    balanceAmount: work.depositEnabled
      ? roundCents(sale - (sale * optionalNumber(work.depositPercent)) / 100)
      : sale,
    effectiveHumanHourly: humanHours > 0 ? roundCents(contribution / humanHours) : undefined,
    marginPerHumanHour: humanHours > 0 ? roundCents(marginAmount / humanHours) : undefined,
    composition: {
      materials: materialsTotal,
      stages: stagesTotal,
      extras: extrasTotal,
      feesTaxMargin: feeAndMarginAmount,
      minimum: minimumAdjustment,
    },
    warnings: [...warnings],
    invalidFields: [...new Set(invalidFields)],
    excessiveMarginOrFee,
    valid,
    actual: {
      entered: actualEntered,
      totalCost: roundCents(actualTotal),
      variance: roundCents(actualTotal - productionCost),
      variancePercent:
        productionCost > 0 && actualEntered
          ? roundCents(((actualTotal - productionCost) / productionCost) * 100)
          : undefined,
      hours: roundCents(actualHours * 100) / 100,
    },
  };
}

export function computeBudgetQuote(draft: BudgetDraftInput): BudgetQuote {
  const work = legacyWork(draft);
  const scenario = computeScenario(draft, work.selectedLevelRank);
  const packages = (draft.levels ?? []).map((level) => {
    const result = level.rank === work.selectedLevelRank ? scenario : computeScenario(draft, level.rank);
    return {
      levelId: level.id,
      rank: level.rank,
      total: result.sale,
      perPiece:
        result.validPieces && result.pieces > 0 ? roundCents(result.sale / result.pieces) : 0,
      valid: result.valid,
    };
  });
  let resolved: BudgetQuote['resolved'];
  if (scenario.valid) {
    resolved = { pieces: scenario.pieces, total: scenario.sale, source: 'live' };
  } else {
    const stages = legacyStages(draft);
    const hasCurrentCosts =
      draft.materials.length > 0 ||
      stages.length > 0 ||
      [
        work.setup,
        work.minimum,
        work.packaging,
        work.overhead,
        work.shipping,
        work.channelPercent,
        work.channelFixed,
        work.taxPercent,
        work.margin,
      ].some((value) => value.trim() !== '');
    if (!hasCurrentCosts && draft.prepared && draft.prepared.total > 0) {
      resolved = { pieces: draft.prepared.pieces, total: draft.prepared.total, source: 'saved' };
    }
  }
  return { ...scenario, packages, resolved };
}
