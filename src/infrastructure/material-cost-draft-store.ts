import { withStorageLock } from './storage-lock';

export const materialCostDraftKey = 'minipaint:material-costs:v1';
export const materialCostRecoveryKey = 'minipaint:material-costs:recovery:v1';
export const materialUnits = ['g', 'kg', 'mL', 'L', 'un.'] as const;
export type MaterialEntry = {
  id: number;
  name: string;
  unit: (typeof materialUnits)[number];
  price: string;
  packageSize: string;
  used: string;
  includeInQuote?: true;
  /**
   * True when price/packageSize are a reference estimate the user never
   * entered (wishlist paints have no catalog price). The budget UI must
   * label it visibly; editing price or package size clears the flag.
   */
  priceEstimate?: true;
};

export const proposalDefaults = {
  seller: '',
  contact: '',
  client: '',
  project: '',
  validity: '',
  terms: '',
  quoteTheme: 'editorial',
  quoteAccent: '#ff6b4a',
  quoteLogo: '',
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
  proposal?: Partial<ProposalFields>;
  fields: Pick<ProposalFields, (typeof proposalTextKeys)[number]>;
};
/**
 * True only when two archived proposals are the same work: pieces, total,
 * texts, supplies and every proposal field (production costs included).
 * Deciding "already archived" from pieces+total+texts alone discarded a
 * draft whose supplies differed. Material ids are local bookkeeping and
 * savedAt is metadata, so neither counts. Legacy entries without
 * materials/proposal only match equally empty entries.
 */
export function isSameArchivedProposal(
  a: ArchivedProposal,
  b: ArchivedProposal,
): boolean {
  if (a.pieces !== b.pieces || a.total !== b.total) return false;
  if ((a.batch ?? String(a.pieces)) !== (b.batch ?? String(b.pieces)))
    return false;
  if (!proposalTextKeys.every((key) => a.fields[key] === b.fields[key]))
    return false;
  const materialsA = a.materials ?? [];
  const materialsB = b.materials ?? [];
  if (materialsA.length !== materialsB.length) return false;
  const sameMaterial = (x: MaterialEntry, y: MaterialEntry) =>
    x.name === y.name &&
    x.unit === y.unit &&
    x.price === y.price &&
    x.packageSize === y.packageSize &&
    x.used === y.used &&
    (x.includeInQuote ?? false) === (y.includeInQuote ?? false) &&
    (x.priceEstimate ?? false) === (y.priceEstimate ?? false);
  if (!materialsA.every((item, index) => sameMaterial(item, materialsB[index]!)))
    return false;
  return (Object.keys(proposalDefaults) as (keyof ProposalFields)[]).every(
    (key) =>
      (a.proposal?.[key] ?? proposalDefaults[key]) ===
      (b.proposal?.[key] ?? proposalDefaults[key]),
  );
}

export type MaterialCostDraft = {
  batch: string;
  materials: MaterialEntry[];
  proposal: ProposalFields;
  presets?: MaterialEntry[];
  prepared?: { pieces: number; total: number; savedAt?: string };
  archive?: ArchivedProposal[];
};

export const emptyMaterialCostDraft: MaterialCostDraft = {
  batch: '1',
  materials: [],
  proposal: proposalDefaults,
};

function isEntry(value: unknown): value is MaterialEntry {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<MaterialEntry>;
  return (
    Number.isSafeInteger(row.id) &&
    typeof row.id === 'number' &&
    row.id >= 0 &&
    typeof row.name === 'string' &&
    row.unit !== undefined &&
    materialUnits.includes(row.unit) &&
    typeof row.price === 'string' &&
    typeof row.packageSize === 'string' &&
    typeof row.used === 'string' &&
    (row.includeInQuote === undefined || row.includeInQuote === true) &&
    (row.priceEstimate === undefined || row.priceEstimate === true)
  );
}

function sanitizeProposalFields(
  raw: Partial<ProposalFields> | undefined,
): Partial<ProposalFields> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const result: Partial<ProposalFields> = {};
  for (const key of Object.keys(proposalDefaults) as (keyof ProposalFields)[]) {
    const value = raw[key];
    if (typeof value === 'string') result[key] = value;
  }
  return result;
}

function deduplicateEntries(entries: MaterialEntry[]): MaterialEntry[] {
  return [...new Map(entries.map((row) => [row.id, row])).values()];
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

function cleanArchive(value: unknown): ArchivedProposal[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (
      !raw ||
      typeof raw !== 'object' ||
      !Number.isSafeInteger(raw.pieces) ||
      raw.pieces < 1 ||
      !Number.isFinite(raw.total) ||
      raw.total <= 0 ||
      !raw.fields ||
      typeof raw.fields !== 'object' ||
      !proposalTextKeys.every((key) => typeof raw.fields[key] === 'string')
    ) {
      return [];
    }
    const cleaned: ArchivedProposal = {
      pieces: raw.pieces,
      total: raw.total,
      fields: Object.fromEntries(
        proposalTextKeys.map((key) => [key, raw.fields[key]]),
      ) as ArchivedProposal['fields'],
    };
    if (typeof raw.savedAt === 'string' && raw.savedAt) {
      cleaned.savedAt = raw.savedAt;
    }
    if (typeof raw.batch === 'string' && raw.batch.trim()) {
      cleaned.batch = raw.batch;
    }
    if (Array.isArray(raw.materials)) {
      cleaned.materials = deduplicateEntries(raw.materials.filter(isEntry));
    }
    const cleanProps = sanitizeProposalFields(raw.proposal);
    if (cleanProps) {
      cleaned.proposal = cleanProps;
    }
    return [cleaned];
  });
}

export function readMaterialCostDraft(): MaterialCostDraft | undefined {
  let rawText: string | null = null;
  try {
    rawText = localStorage.getItem(materialCostDraftKey);
    const decoded: unknown = JSON.parse(rawText ?? 'null');
    if (!decoded || typeof decoded !== 'object' || Array.isArray(decoded)) {
      if (rawText && rawText !== 'null') backupCorruptedDraft(rawText);
      return undefined;
    }
    const { batch, materials, proposal, presets, prepared, archive } =
      decoded as Partial<MaterialCostDraft>;

    let hadCorruption = false;
    const safeBatch =
      typeof batch === 'string' && batch.length > 0 ? batch : '1';
    if (typeof batch !== 'string') hadCorruption = true;

    let safeMaterials: MaterialEntry[] = [];
    if (Array.isArray(materials)) {
      const valid = materials.filter(isEntry);
      safeMaterials = deduplicateEntries(valid);
      if (safeMaterials.length !== materials.length) hadCorruption = true;
    } else if (materials !== undefined) {
      hadCorruption = true;
    }

    const cleanProposal = { ...proposalDefaults };
    for (const key of Object.keys(cleanProposal) as (keyof ProposalFields)[]) {
      const value = proposal?.[key];
      if (typeof value === 'string') cleanProposal[key] = value;
      else if (value !== undefined) hadCorruption = true;
    }

    const clean: MaterialCostDraft = {
      batch: safeBatch,
      materials: safeMaterials,
      proposal: cleanProposal,
    };
    if (Array.isArray(archive)) {
      clean.archive = cleanArchive(archive);
      if (clean.archive.length !== archive.length) hadCorruption = true;
    }
    if (Array.isArray(presets)) {
      clean.presets = deduplicateEntries(presets.filter(isEntry));
      if (clean.presets.length !== presets.length) hadCorruption = true;
    }
    if (
      prepared &&
      typeof prepared === 'object' &&
      Number.isSafeInteger(prepared.pieces) &&
      prepared.pieces > 0 &&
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
    const current = readMaterialCostDraft();
    if (!current && rawText && rawText !== 'null') {
      backupCorruptedDraft(rawText);
    }
    const next = update(current ?? emptyMaterialCostDraft);
    localStorage.setItem(materialCostDraftKey, JSON.stringify(next));
    return next;
  });
}

export function readBudgetHistory() {
  const draft = readMaterialCostDraft();
  return { presets: draft?.presets ?? [], archive: draft?.archive ?? [] };
}

export function parseBudgetHistory(value: unknown) {
  if (!value || typeof value !== 'object')
    throw new Error('Backup de orçamento inválido.');
  const { presets, archive } = value as Partial<MaterialCostDraft>;
  const clean = cleanArchive(archive);
  if (
    !Array.isArray(presets) ||
    !presets.every(isEntry) ||
    !Array.isArray(archive) ||
    clean.length !== archive.length
  ) {
    throw new Error('Backup de orçamento inválido.');
  }
  return { presets, archive: clean };
}

export async function mergeBudgetHistory(
  incoming: ReturnType<typeof parseBudgetHistory>,
) {
  await updateMaterialCostDraft((draft) => {
    const presets = [...(draft.presets ?? [])];
    const names = new Set(
      presets.map(({ name, unit }) => JSON.stringify([name, unit])),
    );
    const usedIds = new Set(
      [...draft.materials, ...presets].map(({ id }) => id),
    );
    let nextId = 0;
    for (const preset of incoming.presets) {
      const key = JSON.stringify([preset.name, preset.unit]);
      if (names.has(key)) continue;
      while (usedIds.has(nextId)) nextId++;
      presets.push({ ...preset, id: nextId });
      usedIds.add(nextId);
      names.add(key);
    }
    const archive = [...(draft.archive ?? [])];
    for (const entry of incoming.archive) {
      if (archive.some((existing) => isSameArchivedProposal(entry, existing)))
        continue;
      archive.push(entry);
    }
    return { ...draft, presets, archive };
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
 * silent invented price inside a quote total (revisão 17/12).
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
    /** Real catalog price/package when the catalog ever provides them. */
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
      const label = suffix
        ? `${paint.brand} · ${paint.name} (${suffix})`
        : `${paint.brand} · ${paint.name}`;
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
        ...(hasRealPrice ? {} : { priceEstimate: true as const }),
      });
    }
    addedCount = additions.length;
    if (!addedCount) return draft;
    return {
      ...draft,
      materials: [...draft.materials, ...additions],
    };
  });
  window.dispatchEvent(new Event(budgetSyncEventName));
  return { added: addedCount, estimated: estimatedCount };
}
