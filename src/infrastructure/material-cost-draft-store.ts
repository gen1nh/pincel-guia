import {
  budgetBases,
  budgetRateKinds,
  budgetStageKinds,
  defaultServiceLevels,
  emptyAtelierProfile,
  emptyBudgetActuals,
  emptyBudgetWork,
  materialRoles,
  type AtelierProfile,
  type BudgetActuals,
  type BudgetBasis,
  type BudgetChannel,
  type BudgetStage,
  type BudgetWork,
  type MaterialRole,
  type ServiceLevelDefinition,
} from '../domain/budget/model';
import { withStorageLock } from './storage-lock';

export const materialCostDraftKey = 'minipaint:material-costs:v1';
export const materialCostRecoveryKey = 'minipaint:material-costs:recovery:v1';
export const materialUnits = ['g', 'kg', 'mL', 'L', 'un.'] as const;
export type MaterialUnit = (typeof materialUnits)[number];

export type MaterialEntry = {
  id: number;
  name: string;
  unit: MaterialUnit;
  price: string;
  packageSize: string;
  used: string;
  includeInQuote?: true;
  active?: boolean;
  basis?: BudgetBasis;
  role?: MaterialRole;
  usedUnit?: MaterialUnit;
  density?: string;
  levelRank?: number;
  sourceKey?: string;
  /**
   * True when price/packageSize are a reference estimate the user never
   * entered. The UI must label it; editing price/package clears it.
   */
  priceEstimate?: true;
};

export const proposalDefaults = {
  seller: '',
  contact: '',
  subtitle: '',
  client: '',
  project: '',
  validity: '',
  terms: '',
  quoteTheme: 'editorial',
  quoteAccent: '#ff6b4a',
  quoteLogo: '',
  // Legacy numeric fields are migrated into stages/work on read and then
  // cleared. They remain in the type so old drafts/backups can be read.
  laborHours: '',
  hourlyRate: '',
  packaging: '',
  shipping: '',
  overhead: '',
  fee: '',
  margin: '',
};

export type ProposalFields = typeof proposalDefaults;
export const proposalTextKeys = [
  'seller',
  'client',
  'project',
  'validity',
  'terms',
] as const;

export type ArchivedProposal = {
  pieces: number;
  total: number;
  savedAt?: string;
  batch?: string;
  materials?: MaterialEntry[];
  /** Logo is deliberately omitted: history reuses the current logo. */
  proposal?: Partial<ProposalFields>;
  work?: BudgetWork;
  stages?: BudgetStage[];
  actuals?: BudgetActuals;
  fields: Pick<ProposalFields, (typeof proposalTextKeys)[number]>;
};

export type MaterialCostDraft = {
  schemaVersion: 2;
  batch: string;
  materials: MaterialEntry[];
  proposal: ProposalFields;
  profile: AtelierProfile;
  work: BudgetWork;
  stages: BudgetStage[];
  actuals: BudgetActuals;
  presets?: MaterialEntry[];
  prepared?: { pieces: number; total: number; savedAt?: string };
  archive?: ArchivedProposal[];
};

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createEmptyMaterialCostDraft(): MaterialCostDraft {
  return {
    schemaVersion: 2,
    batch: '1',
    materials: [],
    proposal: { ...proposalDefaults },
    profile: clone(emptyAtelierProfile),
    work: clone(emptyBudgetWork),
    stages: [],
    actuals: { ...emptyBudgetActuals },
  };
}

export const emptyMaterialCostDraft: MaterialCostDraft =
  createEmptyMaterialCostDraft();

type RecordValue = Record<string, unknown>;
const isRecord = (value: unknown): value is RecordValue =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value));
const text = (value: unknown, fallback = '', max = 4000) =>
  typeof value === 'string' ? value.slice(0, max) : fallback;
const bool = (value: unknown, fallback = false) =>
  typeof value === 'boolean' ? value : fallback;
const rank = (value: unknown, fallback = 0) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(1000, Math.max(0, Math.round(value)))
    : fallback;
const oneOf = <T extends readonly string[]>(
  value: unknown,
  values: T,
  fallback: T[number],
): T[number] =>
  typeof value === 'string' && values.includes(value)
    ? (value as T[number])
    : fallback;

function cleanMaterial(
  value: unknown,
  preset = false,
): MaterialEntry | undefined {
  if (!isRecord(value)) return undefined;
  if (
    !Number.isSafeInteger(value.id) ||
    typeof value.id !== 'number' ||
    value.id < 0 ||
    typeof value.name !== 'string' ||
    typeof value.price !== 'string' ||
    typeof value.packageSize !== 'string' ||
    typeof value.used !== 'string' ||
    !materialUnits.includes(value.unit as MaterialUnit)
  ) {
    return undefined;
  }
  const unit = value.unit as MaterialUnit;
  const hasValues = [value.price, value.packageSize, value.used].some(
    (item) => typeof item === 'string' && item.trim(),
  );
  const entry: MaterialEntry = {
    id: value.id,
    name: text(value.name, '', 300),
    unit,
    price: text(value.price, '', 100),
    packageSize: text(value.packageSize, '', 100),
    used: preset ? '' : text(value.used, '', 100),
    active:
      typeof value.active === 'boolean'
        ? value.active
        : value.includeInQuote === true || hasValues,
    basis: oneOf(value.basis, budgetBases, 'job'),
    role: oneOf(value.role, materialRoles, 'other'),
    usedUnit: materialUnits.includes(value.usedUnit as MaterialUnit)
      ? (value.usedUnit as MaterialUnit)
      : unit,
    density: text(value.density, '', 100),
    levelRank: rank(value.levelRank),
  };
  if (value.includeInQuote === true) entry.includeInQuote = true;
  if (value.priceEstimate === true) entry.priceEstimate = true;
  if (typeof value.sourceKey === 'string' && value.sourceKey) {
    entry.sourceKey = value.sourceKey.slice(0, 100);
  }
  return entry;
}

function isEntry(value: unknown): value is MaterialEntry {
  return cleanMaterial(value) !== undefined;
}

function deduplicateEntries(entries: MaterialEntry[]): MaterialEntry[] {
  return [...new Map(entries.map((row) => [row.id, row])).values()];
}

export function materialPresetKey(item: MaterialEntry): string {
  return JSON.stringify([
    item.name.trim().toLowerCase(),
    item.unit,
    item.packageSize.trim(),
    item.usedUnit ?? item.unit,
    item.density?.trim() ?? '',
    item.role ?? 'other',
  ]);
}

function cleanStage(value: unknown, index: number): BudgetStage | undefined {
  if (!isRecord(value)) return undefined;
  const kind = oneOf(value.kind, budgetStageKinds, 'manual');
  return {
    id: text(value.id, `stage-restored-${index}`, 100) || `stage-${index}`,
    kind,
    label: text(value.label, '', 300),
    enabled: bool(value.enabled, true),
    basis: oneOf(value.basis, budgetBases, 'job'),
    billing: value.billing === 'fixed' ? 'fixed' : 'hourly',
    rateKind: oneOf(value.rateKind, budgetRateKinds, 'manual'),
    hours: text(value.hours, '', 100),
    rate: text(value.rate, '', 100),
    fixed: text(value.fixed, '', 100),
    levelRank: rank(value.levelRank),
    includesMaterial: bool(value.includesMaterial),
    actualHours: text(value.actualHours, '', 100),
    actualCost: text(value.actualCost, '', 100),
  };
}

function cleanStages(value: unknown): BudgetStage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item, index) => {
    const stage = cleanStage(item, index);
    return stage ? [stage] : [];
  });
}

function cleanChannel(
  value: unknown,
  index: number,
): BudgetChannel | undefined {
  if (!isRecord(value)) return undefined;
  return {
    id: text(value.id, `channel-${index}`, 100) || `channel-${index}`,
    name: text(value.name, '', 200),
    percent: text(value.percent, '', 100),
    fixed: text(value.fixed, '', 100),
    feeOnShipping: bool(value.feeOnShipping),
  };
}

function cleanLevel(value: unknown): ServiceLevelDefinition | undefined {
  if (!isRecord(value) || typeof value.id !== 'string' || !value.id) {
    return undefined;
  }
  return {
    id: value.id.slice(0, 100),
    rank: rank(value.rank, 80),
    label: text(value.label, '', 200),
    inclusions: text(value.inclusions, '', 1000),
    custom: true,
  };
}

export function cleanAtelierProfile(value: unknown): AtelierProfile {
  const raw = isRecord(value) ? value : {};
  const beginner = isRecord(raw.beginner) ? raw.beginner : {};
  const includes = isRecord(raw.machineIncludes) ? raw.machineIncludes : {};
  const enabled = Array.isArray(raw.enabledLevelIds)
    ? raw.enabledLevelIds.filter(
        (item): item is string => typeof item === 'string',
      )
    : defaultServiceLevels.map((level) => level.id);
  return {
    machineRate: text(raw.machineRate, '', 100),
    finishingRate: text(raw.finishingRate, '', 100),
    paintingRate: text(raw.paintingRate, '', 100),
    manualRate: text(raw.manualRate, '', 100),
    setup: text(raw.setup, '', 100),
    minimum: text(raw.minimum, '', 100),
    depositPercent: text(raw.depositPercent, '', 100),
    urgencyPercent: text(raw.urgencyPercent, '', 100),
    revisions: text(raw.revisions, '', 300),
    defaultConditions: text(raw.defaultConditions),
    licenseNote: text(raw.licenseNote),
    channels: Array.isArray(raw.channels)
      ? raw.channels.flatMap((item, index) => {
          const channel = cleanChannel(item, index);
          return channel ? [channel] : [];
        })
      : [],
    enabledLevelIds: [...new Set(enabled)].slice(0, 100),
    customLevels: Array.isArray(raw.customLevels)
      ? raw.customLevels.flatMap((item) => {
          const level = cleanLevel(item);
          return level ? [level] : [];
        })
      : [],
    machineIncludes: {
      energy: bool(includes.energy),
      consumables: bool(includes.consumables),
      maintenance: bool(includes.maintenance),
      depreciation: bool(includes.depreciation),
    },
    beginner: {
      monthlyGoal: text(beginner.monthlyGoal, '', 100),
      sellableHours: text(beginner.sellableHours, '', 100),
      applyTo: oneOf(
        beginner.applyTo,
        ['machine', 'finishing', 'painting', 'manual'] as const,
        'manual',
      ),
    },
  };
}

export function cleanBudgetWork(value: unknown): BudgetWork {
  const raw = isRecord(value) ? value : {};
  return {
    ...emptyBudgetWork,
    selectedLevelId: text(raw.selectedLevelId, 'custom', 100) || 'custom',
    selectedLevelRank: rank(raw.selectedLevelRank, 80),
    compareLevels: bool(raw.compareLevels),
    setup: text(raw.setup, '', 100),
    setupBasis: oneOf(raw.setupBasis, budgetBases, 'job'),
    minimum: text(raw.minimum, '', 100),
    minimumScope: raw.minimumScope === 'service' ? 'service' : 'order',
    failurePercent: text(raw.failurePercent, '', 100),
    packagingMode: oneOf(
      raw.packagingMode,
      ['separate', 'materials', 'included', 'none'] as const,
      'separate',
    ),
    packaging: text(raw.packaging, '', 100),
    overhead: text(raw.overhead, '', 100),
    shippingMode: oneOf(
      raw.shippingMode,
      ['separate', 'embedded', 'freeAbove', 'external'] as const,
      'separate',
    ),
    shipping: text(raw.shipping, '', 100),
    freeShippingAbove: text(raw.freeShippingAbove, '', 100),
    shippingPlatform: text(raw.shippingPlatform, '', 300),
    shippingDestination: text(raw.shippingDestination, '', 300),
    urgencyEnabled: bool(raw.urgencyEnabled),
    urgencyPercent: text(raw.urgencyPercent, '', 100),
    urgencyFixed: text(raw.urgencyFixed, '', 100),
    depositEnabled: bool(raw.depositEnabled),
    depositPercent: text(raw.depositPercent, '', 100),
    balanceTerms: text(raw.balanceTerms, '', 1000),
    revisions: text(raw.revisions, '', 300),
    photoApproval: bool(raw.photoApproval),
    productionTime: text(raw.productionTime, '', 300),
    cancellationTerms: text(raw.cancellationTerms),
    licenseNote: text(raw.licenseNote),
    channelId: text(raw.channelId, '', 100),
    channelName: text(raw.channelName, '', 200),
    channelPercent: text(raw.channelPercent, '', 100),
    channelFixed: text(raw.channelFixed, '', 100),
    channelFeeOnShipping: bool(raw.channelFeeOnShipping),
    taxPercent: text(raw.taxPercent, '', 100),
    margin: text(raw.margin, '', 100),
  };
}

function cleanActuals(value: unknown): BudgetActuals {
  const raw = isRecord(value) ? value : {};
  return {
    materials: text(raw.materials, '', 100),
    stages: text(raw.stages, '', 100),
    extras: text(raw.extras, '', 100),
    shipping: text(raw.shipping, '', 100),
    totalCost: text(raw.totalCost, '', 100),
    hours: text(raw.hours, '', 100),
  };
}

function sanitizeProposalFields(
  raw: unknown,
  omitLogo = false,
): Partial<ProposalFields> | undefined {
  if (!isRecord(raw)) return undefined;
  const result: Partial<ProposalFields> = {};
  for (const key of Object.keys(proposalDefaults) as (keyof ProposalFields)[]) {
    if (omitLogo && key === 'quoteLogo') continue;
    const value = raw[key];
    if (typeof value === 'string') {
      result[key] = value.slice(0, key === 'quoteLogo' ? 2_000_000 : 4000);
    }
  }
  return result;
}

function migrateLegacy(
  proposal: ProposalFields,
  rawWork: unknown,
  rawStages: unknown,
): {
  work: BudgetWork;
  stages: BudgetStage[];
  profilePatch: Partial<AtelierProfile>;
} {
  const hasWork = isRecord(rawWork);
  const work = hasWork
    ? cleanBudgetWork(rawWork)
    : cleanBudgetWork({
        ...emptyBudgetWork,
        packaging: proposal.packaging,
        overhead: proposal.overhead,
        // Legacy quotes embedded shipping before fee/margin. Preserve the
        // old total until the user explicitly chooses another rule.
        shippingMode: 'embedded',
        shipping: proposal.shipping,
        channelPercent: proposal.fee,
        margin: proposal.margin,
      });
  let stages = cleanStages(rawStages);
  if (
    !stages.length &&
    (proposal.laborHours.trim() || proposal.hourlyRate.trim())
  ) {
    stages = [
      {
        id: 'legacy-manual',
        kind: 'manual',
        label: '',
        enabled: true,
        basis: 'job',
        billing: 'hourly',
        rateKind: 'manual',
        hours: proposal.laborHours,
        rate: proposal.hourlyRate,
        fixed: '',
        levelRank: 0,
        includesMaterial: false,
        actualHours: '',
        actualCost: '',
      },
    ];
  }
  return {
    work,
    stages,
    profilePatch: proposal.hourlyRate.trim()
      ? { manualRate: proposal.hourlyRate }
      : {},
  };
}

function clearLegacyProposal(proposal: ProposalFields): ProposalFields {
  return {
    ...proposal,
    laborHours: '',
    hourlyRate: '',
    packaging: '',
    shipping: '',
    overhead: '',
    fee: '',
    margin: '',
  };
}

function cleanArchive(value: unknown): ArchivedProposal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (
      !isRecord(raw) ||
      !Number.isSafeInteger(raw.pieces) ||
      typeof raw.pieces !== 'number' ||
      raw.pieces < 1 ||
      typeof raw.total !== 'number' ||
      !Number.isFinite(raw.total) ||
      raw.total <= 0 ||
      !isRecord(raw.fields) ||
      !proposalTextKeys.every(
        (key) => typeof (raw.fields as RecordValue)[key] === 'string',
      )
    ) {
      return [];
    }
    const rawFields = raw.fields as RecordValue;
    const fields = Object.fromEntries(
      proposalTextKeys.map((key) => [key, text(rawFields[key])]),
    ) as ArchivedProposal['fields'];
    const rawProposal = sanitizeProposalFields(raw.proposal, true);
    const fullProposal = {
      ...proposalDefaults,
      ...rawProposal,
      ...fields,
    };
    const migrated = migrateLegacy(fullProposal, raw.work, raw.stages);
    const cleaned: ArchivedProposal = {
      pieces: raw.pieces,
      total: raw.total,
      fields,
      proposal: clearLegacyProposal({
        ...fullProposal,
        quoteLogo: '',
      }),
      work: migrated.work,
      stages: migrated.stages,
      actuals: cleanActuals(raw.actuals),
    };
    delete cleaned.proposal?.quoteLogo;
    if (typeof raw.savedAt === 'string' && raw.savedAt) {
      cleaned.savedAt = raw.savedAt;
    }
    if (typeof raw.batch === 'string' && raw.batch.trim()) {
      cleaned.batch = raw.batch;
    }
    if (Array.isArray(raw.materials)) {
      cleaned.materials = deduplicateEntries(
        raw.materials.flatMap((item) => {
          const material = cleanMaterial(item);
          return material ? [material] : [];
        }),
      );
    }
    return [cleaned];
  });
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (isRecord(value)) {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stable(value[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function normalizedArchive(entry: ArchivedProposal) {
  const proposal = { ...(entry.proposal ?? {}) };
  delete proposal.quoteLogo;
  for (const key of [
    'laborHours',
    'hourlyRate',
    'packaging',
    'shipping',
    'overhead',
    'fee',
    'margin',
  ] as const) {
    delete proposal[key];
  }
  return {
    pieces: entry.pieces,
    total: entry.total,
    batch: entry.batch ?? String(entry.pieces),
    fields: entry.fields,
    materials: (entry.materials ?? []).map((item) => {
      const { id, ...rest } = item;
      void id;
      return rest;
    }),
    proposal,
    work: entry.work ?? null,
    stages: (entry.stages ?? []).map((stage) => {
      const { id, ...rest } = stage;
      void id;
      return rest;
    }),
    actuals: entry.actuals ?? null,
  };
}

/**
 * True only when two archived proposals are the same work. Ids, savedAt
 * and logo are bookkeeping/presentation, not the quoted work.
 */
export function isSameArchivedProposal(
  a: ArchivedProposal,
  b: ArchivedProposal,
): boolean {
  return stable(normalizedArchive(a)) === stable(normalizedArchive(b));
}

function backupCorruptedDraft(rawText: string) {
  try {
    if (rawText && rawText !== 'null') {
      localStorage.setItem(materialCostRecoveryKey, rawText);
    }
  } catch {
    // Recovery backup is best-effort when storage is full.
  }
}

export function readMaterialCostDraft(): MaterialCostDraft | undefined {
  let rawText: string | null = null;
  try {
    rawText = localStorage.getItem(materialCostDraftKey);
    const decoded: unknown = JSON.parse(rawText ?? 'null');
    if (!isRecord(decoded)) {
      if (rawText && rawText !== 'null') backupCorruptedDraft(rawText);
      return undefined;
    }
    if (
      typeof decoded.schemaVersion === 'number' &&
      decoded.schemaVersion > 2
    ) {
      // A newer app wrote this draft. Preserve it untouched instead of
      // downgrading and losing fields this version does not understand.
      backupCorruptedDraft(rawText ?? '');
      return undefined;
    }

    let hadCorruption = false;
    const safeBatch =
      typeof decoded.batch === 'string' && decoded.batch.length > 0
        ? decoded.batch
        : '1';
    if (typeof decoded.batch !== 'string') hadCorruption = true;

    let safeMaterials: MaterialEntry[] = [];
    if (Array.isArray(decoded.materials)) {
      safeMaterials = deduplicateEntries(
        decoded.materials.flatMap((item) => {
          const material = cleanMaterial(item);
          return material ? [material] : [];
        }),
      );
      if (safeMaterials.length !== decoded.materials.length)
        hadCorruption = true;
    } else if (decoded.materials !== undefined) {
      hadCorruption = true;
    }

    const proposal = { ...proposalDefaults };
    if (isRecord(decoded.proposal)) {
      for (const key of Object.keys(proposal) as (keyof ProposalFields)[]) {
        const value = decoded.proposal[key];
        if (typeof value === 'string') proposal[key] = value;
        else if (value !== undefined) hadCorruption = true;
      }
    } else if (decoded.proposal !== undefined) {
      hadCorruption = true;
    }

    const migrated = migrateLegacy(proposal, decoded.work, decoded.stages);
    const profile = cleanAtelierProfile(decoded.profile);
    if (!profile.manualRate && migrated.profilePatch.manualRate) {
      profile.manualRate = migrated.profilePatch.manualRate;
    }

    const archive = Array.isArray(decoded.archive)
      ? cleanArchive(decoded.archive)
      : undefined;
    if (
      archive &&
      Array.isArray(decoded.archive) &&
      archive.length !== decoded.archive.length
    ) {
      hadCorruption = true;
    }
    // Preserve one historical logo as the current logo before stripping
    // repeated copies from archive entries.
    if (!proposal.quoteLogo && Array.isArray(decoded.archive)) {
      for (const item of decoded.archive) {
        if (
          isRecord(item) &&
          isRecord(item.proposal) &&
          typeof item.proposal.quoteLogo === 'string' &&
          item.proposal.quoteLogo
        ) {
          proposal.quoteLogo = item.proposal.quoteLogo;
          break;
        }
      }
    }

    const clean: MaterialCostDraft = {
      schemaVersion: 2,
      batch: safeBatch,
      materials: safeMaterials,
      proposal: clearLegacyProposal(proposal),
      profile,
      work: migrated.work,
      stages: migrated.stages,
      actuals: cleanActuals(decoded.actuals),
    };
    if (archive) clean.archive = archive;
    if (Array.isArray(decoded.presets)) {
      clean.presets = deduplicateEntries(
        decoded.presets.flatMap((item) => {
          const preset = cleanMaterial(item, true);
          return preset ? [preset] : [];
        }),
      );
      if (clean.presets.length !== decoded.presets.length) hadCorruption = true;
    }
    const prepared = decoded.prepared;
    if (
      isRecord(prepared) &&
      Number.isSafeInteger(prepared.pieces) &&
      typeof prepared.pieces === 'number' &&
      prepared.pieces > 0 &&
      typeof prepared.total === 'number' &&
      Number.isFinite(prepared.total) &&
      prepared.total >= 0
    ) {
      clean.prepared = {
        pieces: prepared.pieces,
        total: prepared.total,
        ...(typeof prepared.savedAt === 'string' && prepared.savedAt
          ? { savedAt: prepared.savedAt }
          : {}),
      };
    }
    if (hadCorruption && rawText) backupCorruptedDraft(rawText);
    return clean;
  } catch {
    if (rawText) backupCorruptedDraft(rawText);
    return undefined;
  }
}

export function updateMaterialCostDraft(
  update: (draft: MaterialCostDraft) => MaterialCostDraft,
) {
  return withStorageLock(materialCostDraftKey, () => {
    const rawText = localStorage.getItem(materialCostDraftKey);
    if (rawText) {
      try {
        const decoded: unknown = JSON.parse(rawText);
        if (
          isRecord(decoded) &&
          typeof decoded.schemaVersion === 'number' &&
          decoded.schemaVersion > 2
        ) {
          backupCorruptedDraft(rawText);
          throw new Error('Orçamento salvo por uma versão mais nova.');
        }
      } catch (error) {
        if (
          error instanceof Error &&
          error.message.includes('versão mais nova')
        ) {
          throw error;
        }
      }
    }
    const current = readMaterialCostDraft();
    if (!current && rawText && rawText !== 'null') {
      backupCorruptedDraft(rawText);
    }
    const next = update(current ?? createEmptyMaterialCostDraft());
    localStorage.setItem(
      materialCostDraftKey,
      JSON.stringify({ ...next, schemaVersion: 2 }),
    );
    return next;
  });
}

export function readBudgetHistory() {
  const draft = readMaterialCostDraft();
  return {
    presets: draft?.presets ?? [],
    archive: draft?.archive ?? [],
    profile: draft?.profile ?? clone(emptyAtelierProfile),
  };
}

export function parseBudgetHistory(value: unknown) {
  if (!isRecord(value)) throw new Error('Backup de orçamento inválido.');
  const { presets, archive, profile } = value;
  const clean = cleanArchive(archive);
  if (
    !Array.isArray(presets) ||
    !presets.every(isEntry) ||
    !Array.isArray(archive) ||
    clean.length !== archive.length
  ) {
    throw new Error('Backup de orçamento inválido.');
  }
  return {
    presets: deduplicateEntries(
      presets.flatMap((item) => {
        const preset = cleanMaterial(item, true);
        return preset ? [preset] : [];
      }),
    ),
    archive: clean,
    profile: profile === undefined ? undefined : cleanAtelierProfile(profile),
  };
}

function mergeProfile(
  current: AtelierProfile,
  incoming: AtelierProfile | undefined,
): AtelierProfile {
  if (!incoming) return current;
  const merged = clone(current);
  const scalarKeys = [
    'machineRate',
    'finishingRate',
    'paintingRate',
    'manualRate',
    'setup',
    'minimum',
    'depositPercent',
    'urgencyPercent',
    'revisions',
    'defaultConditions',
    'licenseNote',
  ] as const;
  for (const key of scalarKeys) {
    if (!merged[key].trim() && incoming[key].trim())
      merged[key] = incoming[key];
  }
  const channelIds = new Set(merged.channels.map((item) => item.id));
  for (const channel of incoming.channels) {
    if (!channelIds.has(channel.id)) merged.channels.push(channel);
  }
  const levelIds = new Set(merged.customLevels.map((item) => item.id));
  for (const level of incoming.customLevels) {
    if (!levelIds.has(level.id)) merged.customLevels.push(level);
  }
  merged.enabledLevelIds = [
    ...new Set([...merged.enabledLevelIds, ...incoming.enabledLevelIds]),
  ];
  merged.machineIncludes = {
    energy: merged.machineIncludes.energy || incoming.machineIncludes.energy,
    consumables:
      merged.machineIncludes.consumables ||
      incoming.machineIncludes.consumables,
    maintenance:
      merged.machineIncludes.maintenance ||
      incoming.machineIncludes.maintenance,
    depreciation:
      merged.machineIncludes.depreciation ||
      incoming.machineIncludes.depreciation,
  };
  if (!merged.beginner.monthlyGoal && incoming.beginner.monthlyGoal) {
    merged.beginner = incoming.beginner;
  }
  return merged;
}

export async function mergeBudgetHistory(
  incoming: ReturnType<typeof parseBudgetHistory>,
) {
  await updateMaterialCostDraft((draft) => {
    const presets = [...(draft.presets ?? [])];
    const keys = new Set(presets.map(materialPresetKey));
    const usedIds = new Set(
      [...draft.materials, ...presets].map(({ id }) => id),
    );
    let nextId = 0;
    for (const preset of incoming.presets) {
      const key = materialPresetKey(preset);
      if (keys.has(key)) continue;
      while (usedIds.has(nextId)) nextId++;
      presets.push({ ...preset, id: nextId, used: '' });
      usedIds.add(nextId);
      keys.add(key);
    }
    const archive = [...(draft.archive ?? [])];
    for (const entry of incoming.archive) {
      if (archive.some((existing) => isSameArchivedProposal(entry, existing)))
        continue;
      archive.push(entry);
    }
    return {
      ...draft,
      presets,
      archive,
      profile: mergeProfile(draft.profile, incoming.profile),
    };
  });
  window.dispatchEvent(
    new StorageEvent('storage', {
      key: materialCostDraftKey,
      storageArea: localStorage,
    }),
  );
}

export const budgetSyncEventName = 'minipaint:budget-sync';

/**
 * Reference estimate for a wishlist paint with no known price. It is
 * always flagged `priceEstimate` and announced to the user — never a
 * silent invented price inside a quote total.
 */
export const wishlistPaintEstimate = { price: '22', packageSize: '17' };

function isPositiveBudgetValue(value: string | undefined): value is string {
  if (!value) return false;
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) && parsed > 0;
}

export async function addPaintsToBudgetDraft(
  paints: ReadonlyArray<{
    brand: string;
    name: string;
    code?: string;
    range?: string;
    price?: string;
    packageSize?: string;
  }>,
): Promise<{ added: number; estimated: number }> {
  if (!paints.length) return { added: 0, estimated: 0 };
  let addedCount = 0;
  let estimatedCount = 0;
  await updateMaterialCostDraft((draft) => {
    const existingNames = new Set(
      draft.materials.map((item) => item.name.trim().toLowerCase()),
    );
    const usedIds = new Set(
      [...draft.materials, ...(draft.presets ?? [])].map(({ id }) => id),
    );
    let nextId = 1;
    const additions: MaterialEntry[] = [];
    for (const paint of paints) {
      const suffix = paint.code || paint.range;
      // Custom paints from Minhas tintas have no brand; never lead the
      // material name with a dangling separator.
      const base = [paint.brand, paint.name].filter(Boolean).join(' · ');
      const label = suffix ? `${base} (${suffix})` : base;
      if (existingNames.has(label.toLowerCase())) continue;
      while (usedIds.has(nextId)) nextId++;
      usedIds.add(nextId);
      existingNames.add(label.toLowerCase());
      const hasRealPrice =
        isPositiveBudgetValue(paint.price) &&
        isPositiveBudgetValue(paint.packageSize);
      if (!hasRealPrice) estimatedCount += 1;
      additions.push({
        id: nextId,
        name: label,
        unit: 'mL',
        price: hasRealPrice ? paint.price! : wishlistPaintEstimate.price,
        packageSize: hasRealPrice
          ? paint.packageSize!
          : wishlistPaintEstimate.packageSize,
        used: '1',
        includeInQuote: true,
        active: true,
        basis: 'job',
        role: 'painting',
        usedUnit: 'mL',
        density: '',
        levelRank: 50,
        ...(hasRealPrice ? {} : { priceEstimate: true as const }),
      });
    }
    addedCount = additions.length;
    if (!addedCount) return draft;
    return { ...draft, materials: [...draft.materials, ...additions] };
  });
  window.dispatchEvent(new Event(budgetSyncEventName));
  return { added: addedCount, estimated: estimatedCount };
}
