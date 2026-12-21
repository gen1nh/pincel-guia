/**
 * Shared budget model.
 *
 * The quote is intentionally open: service levels only decide which
 * editable stages/materials belong to a package. They never carry market
 * prices. Every rate, fee, minimum and commercial condition is supplied
 * by the person using the tool and can be saved in their atelier profile.
 */

export const budgetBases = ['job', 'piece'] as const;
export type BudgetBasis = (typeof budgetBases)[number];

export const materialRoles = [
  'printing',
  'painting',
  'consumable',
  'packaging',
  'other',
] as const;
export type MaterialRole = (typeof materialRoles)[number];

export const budgetStageKinds = [
  'preparation',
  'printing',
  'washing',
  'supportRemoval',
  'finishing',
  'primer',
  'painting',
  'varnish',
  'packaging',
  'service',
  'manual',
  'custom',
] as const;
export type BudgetStageKind = (typeof budgetStageKinds)[number];

export const budgetRateKinds = [
  'machine',
  'finishing',
  'painting',
  'manual',
  'fixed',
] as const;
export type BudgetRateKind = (typeof budgetRateKinds)[number];

export type BudgetStage = {
  id: string;
  kind: BudgetStageKind;
  /** Empty means “use the localized kind label”. */
  label: string;
  enabled: boolean;
  basis: BudgetBasis;
  billing: 'hourly' | 'fixed';
  rateKind: BudgetRateKind;
  hours: string;
  rate: string;
  fixed: string;
  /** Lowest service-level rank that includes this stage. */
  levelRank: number;
  /** Fixed primer/varnish/packaging stages must declare material scope. */
  includesMaterial?: boolean;
  actualHours?: string;
  actualCost?: string;
};

export type ServiceLevelDefinition = {
  id: string;
  rank: number;
  /** Localized by the UI for built-ins; custom levels use label. */
  label?: string;
  inclusions?: string;
  custom?: boolean;
};

/**
 * Cumulative package ranks. A stage/material with levelRank 40 belongs
 * to primer and every richer package, but not to raw/finished packages.
 * Rank 0 is always included, which keeps paint-only and generic quotes
 * working without forcing a printing workflow.
 */
export const defaultServiceLevels: readonly ServiceLevelDefinition[] = [
  { id: 'with-supports', rank: 10 },
  { id: 'raw-clean', rank: 20 },
  { id: 'finished', rank: 30 },
  { id: 'primer', rank: 40 },
  { id: 'paint-simple', rank: 50 },
  { id: 'paint-detailed', rank: 60 },
  { id: 'paint-premium', rank: 70 },
  { id: 'custom', rank: 80 },
] as const;

export type BudgetChannel = {
  id: string;
  name: string;
  percent: string;
  fixed: string;
  feeOnShipping: boolean;
};

export type AtelierProfile = {
  machineRate: string;
  finishingRate: string;
  paintingRate: string;
  manualRate: string;
  setup: string;
  minimum: string;
  depositPercent: string;
  urgencyPercent: string;
  revisions: string;
  defaultConditions: string;
  licenseNote: string;
  channels: BudgetChannel[];
  enabledLevelIds: string[];
  customLevels: ServiceLevelDefinition[];
  machineIncludes: {
    energy: boolean;
    consumables: boolean;
    maintenance: boolean;
    depreciation: boolean;
  };
  beginner: {
    monthlyGoal: string;
    sellableHours: string;
    applyTo: Exclude<BudgetRateKind, 'fixed'>;
  };
};

export const emptyAtelierProfile: AtelierProfile = {
  machineRate: '',
  finishingRate: '',
  paintingRate: '',
  manualRate: '',
  setup: '',
  minimum: '',
  depositPercent: '',
  urgencyPercent: '',
  revisions: '',
  defaultConditions: '',
  licenseNote: '',
  channels: [],
  enabledLevelIds: defaultServiceLevels.map((level) => level.id),
  customLevels: [],
  machineIncludes: {
    energy: false,
    consumables: false,
    maintenance: false,
    depreciation: false,
  },
  beginner: { monthlyGoal: '', sellableHours: '', applyTo: 'manual' },
};

export type ShippingMode = 'separate' | 'embedded' | 'freeAbove' | 'external';
export type PackagingMode = 'separate' | 'materials' | 'included' | 'none';

export type BudgetWork = {
  selectedLevelId: string;
  selectedLevelRank: number;
  compareLevels: boolean;
  setup: string;
  setupBasis: BudgetBasis;
  minimum: string;
  minimumScope: 'order' | 'service';
  failurePercent: string;
  packagingMode: PackagingMode;
  packaging: string;
  overhead: string;
  shippingMode: ShippingMode;
  shipping: string;
  freeShippingAbove: string;
  shippingPlatform: string;
  shippingDestination: string;
  urgencyEnabled: boolean;
  urgencyPercent: string;
  urgencyFixed: string;
  depositEnabled: boolean;
  depositPercent: string;
  balanceTerms: string;
  revisions: string;
  photoApproval: boolean;
  productionTime: string;
  cancellationTerms: string;
  licenseNote: string;
  channelId: string;
  channelName: string;
  channelPercent: string;
  channelFixed: string;
  channelFeeOnShipping: boolean;
  taxPercent: string;
  margin: string;
};

export const emptyBudgetWork: BudgetWork = {
  selectedLevelId: 'custom',
  selectedLevelRank: 80,
  compareLevels: false,
  setup: '',
  setupBasis: 'job',
  minimum: '',
  minimumScope: 'order',
  failurePercent: '',
  packagingMode: 'separate',
  packaging: '',
  overhead: '',
  shippingMode: 'separate',
  shipping: '',
  freeShippingAbove: '',
  shippingPlatform: '',
  shippingDestination: '',
  urgencyEnabled: false,
  urgencyPercent: '',
  urgencyFixed: '',
  depositEnabled: false,
  depositPercent: '',
  balanceTerms: '',
  revisions: '',
  photoApproval: false,
  productionTime: '',
  cancellationTerms: '',
  licenseNote: '',
  channelId: '',
  channelName: '',
  channelPercent: '',
  channelFixed: '',
  channelFeeOnShipping: false,
  taxPercent: '',
  margin: '',
};

export type BudgetActuals = {
  materials: string;
  stages: string;
  extras: string;
  shipping: string;
  totalCost: string;
  hours: string;
};

export const emptyBudgetActuals: BudgetActuals = {
  materials: '',
  stages: '',
  extras: '',
  shipping: '',
  totalCost: '',
  hours: '',
};

export function resolveServiceLevels(
  profile: AtelierProfile,
): ServiceLevelDefinition[] {
  const enabled = new Set(profile.enabledLevelIds);
  const builtIns = defaultServiceLevels.filter((level) =>
    enabled.has(level.id),
  );
  const custom = profile.customLevels.filter((level) =>
    enabled.has(level.id),
  );
  const levels = [...builtIns, ...custom].sort((a, b) => a.rank - b.rank);
  return levels.length ? levels : [...defaultServiceLevels];
}

export function rateForKind(
  profile: AtelierProfile,
  kind: BudgetRateKind,
): string {
  switch (kind) {
    case 'machine':
      return profile.machineRate;
    case 'finishing':
      return profile.finishingRate;
    case 'painting':
      return profile.paintingRate;
    case 'manual':
      return profile.manualRate;
    case 'fixed':
      return '';
  }
}

let stageSequence = 0;
export function newBudgetStageId() {
  stageSequence += 1;
  return `stage-${Date.now().toString(36)}-${stageSequence}`;
}

export function createBudgetStage(
  kind: BudgetStageKind,
  profile: AtelierProfile,
  levelRank = 0,
): BudgetStage {
  const rateKind: BudgetRateKind =
    kind === 'printing' || kind === 'washing'
      ? 'machine'
      : kind === 'painting' || kind === 'varnish'
        ? 'painting'
        : kind === 'manual' || kind === 'service' || kind === 'custom'
          ? 'manual'
          : 'finishing';
  return {
    id: newBudgetStageId(),
    kind,
    label: '',
    enabled: true,
    basis: kind === 'preparation' || kind === 'service' ? 'job' : 'piece',
    billing: 'hourly',
    rateKind,
    hours: '',
    rate: rateForKind(profile, rateKind),
    fixed: '',
    levelRank,
    includesMaterial: false,
    actualHours: '',
    actualCost: '',
  };
}

/** Structure-only presets: inclusions and editable rows, never prices. */
export function stagesForPreset(
  preset: 'resin' | 'print' | 'paint',
  profile: AtelierProfile,
): BudgetStage[] {
  if (preset === 'paint') {
    return [
      createBudgetStage('finishing', profile, 30),
      createBudgetStage('primer', profile, 40),
      createBudgetStage('painting', profile, 50),
      createBudgetStage('varnish', profile, 50),
    ];
  }
  const printing = [
    createBudgetStage('preparation', profile, 10),
    createBudgetStage('printing', profile, 10),
    createBudgetStage('washing', profile, 20),
    createBudgetStage('supportRemoval', profile, 20),
  ];
  if (preset === 'print') return printing;
  return [
    ...printing,
    createBudgetStage('finishing', profile, 30),
    createBudgetStage('primer', profile, 40),
    createBudgetStage('painting', profile, 50),
    createBudgetStage('varnish', profile, 50),
    createBudgetStage('packaging', profile, 0),
  ];
}

export function workFromProfile(profile: AtelierProfile): BudgetWork {
  const channel = profile.channels[0];
  return {
    ...emptyBudgetWork,
    setup: profile.setup,
    minimum: profile.minimum,
    depositEnabled: profile.depositPercent.trim() !== '',
    depositPercent: profile.depositPercent,
    urgencyPercent: profile.urgencyPercent,
    revisions: profile.revisions,
    licenseNote: profile.licenseNote,
    channelId: channel?.id ?? '',
    channelName: channel?.name ?? '',
    channelPercent: channel?.percent ?? '',
    channelFixed: channel?.fixed ?? '',
    channelFeeOnShipping: channel?.feeOnShipping ?? false,
  };
}
