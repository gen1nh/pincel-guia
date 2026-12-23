import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  ArrowLeft,
  Info,
  MoreHorizontal,
  Palette,
  Trash2,
  Upload,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import {
  materialUnits,
  emptyMaterialCostDraft,
  proposalTextKeys,
  isSameArchivedProposal,
  type ArchivedProposal,
  budgetSyncEventName,
  materialCostDraftKey,
  type MaterialCostDraft,
  type ProposalFields,
  readMaterialCostDraft,
  updateMaterialCostDraft,
  addPaintsToBudgetDraft,
  type MaterialEntry,
} from '../../infrastructure/material-cost-draft-store';
import { ConfirmDialog, StudioDialog } from '../../ui/studio-dialog';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { StudioHeading } from '../../ui/studio-heading';
import {
  currencyFormatterFor,
  formatMessage,
  quantityFormatterFor,
  type UiDictionary,
} from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { useStudioNotice } from '../../ui/studio-notice';
import {
  prefersReducedMotion,
  useAnimatedNumber,
} from '../../ui/studio-motion';
import { requestStudioPersistence } from '../../infrastructure/storage-persist';
import { navigateStudio } from '../../infrastructure/studio-navigation';
import { useOwnedPaints } from '../../infrastructure/use-owned-paints';
import {
  canonicalBudgetNumber,
  computeBudgetQuote,
  convertUsedToPackageUnit,
  parseBudgetNumber,
  roundCents,
} from '../../domain/budget/quote';
import {
  emptyAtelierProfile,
  emptyBudgetActuals,
  materialRoles,
  resolveServiceLevels,
  workFromProfile,
  type BudgetBasis,
  type MaterialRole,
  type ServiceLevelDefinition,
} from '../../domain/budget/model';
import {
  formatQuoteIssueDate,
  formatUnitBreakdown,
  normalizeLogoFile,
  quoteAccents,
  quoteThemes,
  studioInitials,
  type QuoteExportCopy,
  type QuoteThemeId,
} from './quote-template';
import { MaterialCatalog } from './material-catalog';
import { MeshEstimator, type IncomingMeshHandoff } from './mesh-estimator';
import type { MaterialChoice } from './material-supplies';
import {
  ActualsSection,
  BudgetDialog,
  BudgetTabs,
  ClosingSection,
  ProfileSection,
  ServiceFlowSection,
  buildClientProposalLines,
  findLevel,
  invalidFieldLabel,
  levelInclusion,
  levelLabel,
  roleLabel,
  stageLabel,
  warningText,
} from './budget-flow';
import '../../ui/tool-panels.css';
import './material-costs.css';

const units = {
  g: ['mass', 1],
  kg: ['mass', 1000],
  mL: ['volume', 1],
  L: ['volume', 1000],
  'un.': ['count', 1],
} as const;

type MaterialValues = Omit<MaterialEntry, 'id'>;

function newMaterialId() {
  const [high = 0, low = 0] = crypto.getRandomValues(new Uint32Array(2));
  return high * 0x200000 + (low & 0x1fffff);
}

/**
 * Fills the v2 fields for drafts stored before the configurable flow, so
 * the UI never has to branch on a missing profile/work/stages/actuals.
 */
function normalizeDraft(draft: MaterialCostDraft): MaterialCostDraft {
  const profile = draft.profile ?? emptyAtelierProfile;
  return {
    ...draft,
    schemaVersion: 2,
    profile,
    work: draft.work ?? workFromProfile(profile),
    stages: draft.stages ?? [],
    actuals: draft.actuals ?? emptyBudgetActuals,
    proposal: {
      ...emptyMaterialCostDraft.proposal,
      ...draft.proposal,
      subtitle: draft.proposal.subtitle ?? '',
    },
  };
}

function readDraft(): MaterialCostDraft {
  return normalizeDraft(readMaterialCostDraft() ?? emptyMaterialCostDraft);
}

function changeUnit(item: MaterialValues, unit: MaterialEntry['unit']) {
  if (unit === item.unit) return item;
  // Only the package size changes unit. The used quantity keeps its own
  // unit; g/mL conversion uses the density the user informed, and the
  // stored number is canonical (never a thousands separator).
  const converted = convertUsedToPackageUnit(
    parseBudgetNumber(item.packageSize),
    item.unit,
    unit,
    parseBudgetNumber(item.density ?? ''),
  );
  return {
    ...item,
    unit,
    packageSize: Number.isFinite(converted)
      ? canonicalBudgetNumber(converted)
      : '',
  };
}

function materialDefaults(choice: MaterialChoice): MaterialValues {
  return {
    name: choice.name,
    unit: choice.unit,
    packageSize: choice.packageSize,
    price: '',
    used: '',
    includeInQuote: true,
    active: true,
    basis: choice.basis ?? 'job',
    role: choice.role ?? 'other',
    usedUnit: choice.usedUnit ?? choice.unit,
    density: '',
    levelRank: choice.levelRank ?? 0,
  };
}

function describeMaterialStatus(
  item: MaterialEntry,
  cost: number | undefined,
  draft: MaterialCostDraft,
  t: UiDictionary,
  currency: Intl.NumberFormat,
  quantityFormat: Intl.NumberFormat,
) {
  const bf = t.budgetFull;
  const flow = t.budgetFlow;
  if (item.active === false) {
    return {
      complete: false,
      state: 'inactive' as const,
      detail: flow.inactiveMaterial,
      priceText: '—',
    };
  }
  if ((item.levelRank ?? 0) > draft.work.selectedLevelRank) {
    return {
      complete: false,
      state: 'inactive' as const,
      detail: flow.notInLevel,
      priceText: '—',
    };
  }
  if (item.role === 'packaging' && draft.work.packagingMode !== 'materials') {
    return {
      complete: false,
      state: 'inactive' as const,
      detail: flow.packagingMaterials,
      priceText: '—',
    };
  }
  const price = parseBudgetNumber(item.price);
  const pkg = parseBudgetNumber(item.packageSize);
  const used = parseBudgetNumber(item.used);
  const usedUnit = item.usedUnit ?? item.unit;
  if (cost !== undefined) {
    return {
      complete: true,
      state: 'ready' as const,
      detail:
        usedUnit === item.unit
          ? formatMessage(bf.statusDetail, {
              used: quantityFormat.format(used),
              package: quantityFormat.format(pkg),
              unit: item.unit,
              price: currency.format(price),
            })
          : `${quantityFormat.format(used)} ${usedUnit} · ${quantityFormat.format(pkg)} ${item.unit} × ${currency.format(price)}`,
      priceText: currency.format(cost),
    };
  }
  const missing: string[] = [];
  if (!Number.isFinite(price) || price < 0) missing.push(bf.missingPrice);
  if (!Number.isFinite(pkg) || pkg <= 0) missing.push(bf.missingPackage);
  if (!Number.isFinite(used) || used < 0) missing.push(bf.missingUsed);
  if (
    Number.isFinite(used) &&
    !Number.isFinite(
      convertUsedToPackageUnit(
        used,
        usedUnit,
        item.unit,
        parseBudgetNumber(item.density ?? ''),
      ),
    )
  ) {
    missing.push(flow.density);
  }
  return {
    complete: false,
    state: 'pending' as const,
    detail: missing.length
      ? formatMessage(bf.statusMissing, { items: missing.join(', ') })
      : bf.statusPendingValues,
    priceText: bf.statusPending,
  };
}

function quoteEntryFromDraft(
  draft: MaterialCostDraft,
  levels: readonly ServiceLevelDefinition[],
): ArchivedProposal | undefined {
  const quote = computeBudgetQuote({ ...draft, levels }).resolved;
  if (!quote || quote.total <= 0) return undefined;
  const fields = Object.fromEntries(
    proposalTextKeys.map((key) => [key, draft.proposal[key]]),
  ) as ArchivedProposal['fields'];
  // The logo belongs to the atelier, not to the archived snapshot.
  const proposalSnapshot: Partial<ProposalFields> = { ...draft.proposal };
  delete proposalSnapshot.quoteLogo;
  return {
    pieces: quote.pieces,
    total: quote.total,
    savedAt: new Date().toISOString(),
    batch: draft.batch,
    materials: draft.materials.map((item) => ({ ...item })),
    proposal: proposalSnapshot,
    fields,
    work: { ...draft.work },
    stages: draft.stages.map((stage) => ({ ...stage })),
    actuals: { ...draft.actuals },
  };
}

/** A fresh job that keeps identity, profile, presets and history. */
function freshJobDraft(
  current: MaterialCostDraft,
  archive: ArchivedProposal[] | undefined,
): MaterialCostDraft {
  return {
    ...emptyMaterialCostDraft,
    schemaVersion: 2,
    batch: '1',
    materials: [],
    profile: current.profile,
    work: workFromProfile(current.profile),
    stages: [],
    actuals: { ...emptyBudgetActuals },
    presets: current.presets,
    archive,
    prepared: undefined,
    proposal: {
      ...emptyMaterialCostDraft.proposal,
      seller: current.proposal.seller,
      contact: current.proposal.contact,
      subtitle: current.proposal.subtitle,
      quoteTheme: current.proposal.quoteTheme,
      quoteAccent: current.proposal.quoteAccent,
      quoteLogo: current.proposal.quoteLogo,
    },
  };
}

function MaterialEditor({
  initial,
  levels,
  presets,
  onUsePreset,
  onRemovePreset,
  onSavePreset,
  onClose,
  onSave,
  onRemove,
}: {
  initial: MaterialEntry | null;
  levels: readonly ServiceLevelDefinition[];
  presets: readonly MaterialEntry[];
  onUsePreset: (preset: MaterialEntry) => void;
  onRemovePreset: (preset: MaterialEntry) => void;
  onSavePreset: (item: MaterialEntry) => void;
  onClose: () => void;
  onSave: (value: MaterialValues) => void;
  onRemove: () => void;
}) {
  const { t } = useStudioPreferences();
  const bf = t.budgetFull;
  const flow = t.budgetFlow;
  const [tab, setTab] = useState<'main' | 'adjust'>('main');
  const [item, setItem] = useState<MaterialValues | null>(() =>
    initial
      ? {
          ...materialDefaults(initial),
          ...initial,
          active: initial.active ?? true,
          basis: initial.basis ?? 'job',
          role: initial.role ?? 'other',
          usedUnit: initial.usedUnit ?? initial.unit,
          density: initial.density ?? '',
          levelRank: initial.levelRank ?? 0,
        }
      : null,
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const focusField = useRef<'name' | 'price'>('name');
  const choosing = !item;
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (!element.open) element.showModal();
    const target = choosing
      ? '[data-catalog-focus]'
      : '[data-field="' + focusField.current + '"]';
    element
      .querySelector<HTMLInputElement>(target)
      ?.focus({ preventScroll: true });
  }, [choosing]);

  function select(choice: MaterialChoice) {
    focusField.current = choice.name ? 'price' : 'name';
    // A new pick lands on the main tab, where the focused field lives.
    setTab('main');
    setItem(materialDefaults(choice));
  }

  const usedUnit = item?.usedUnit ?? item?.unit;
  const needsDensity = Boolean(
    item &&
    usedUnit &&
    units[usedUnit][0] !== units[item.unit][0] &&
    units[usedUnit][0] !== 'count' &&
    units[item.unit][0] !== 'count',
  );
  const numericInvalid = (value: string, allowZero: boolean) => {
    if (!value.trim()) return false;
    const parsed = parseBudgetNumber(value);
    return !Number.isFinite(parsed) || (allowZero ? parsed < 0 : parsed <= 0);
  };

  return (
    <StudioDialog
      dialogRef={dialog}
      title={initial ? bf.editorEditTitle : bf.editorAddTitle}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      {!initial && (
        <div hidden={!choosing}>
          <MaterialCatalog onAdd={select} />
          {presets.length > 0 && (
            <section
              className="budget-editor-presets"
              aria-label={flow.savedPresets}
            >
              <h3>{flow.savedPresets}</h3>
              <ul>
                {presets.map((preset) => (
                  <li key={preset.id}>
                    <span>
                      {preset.name} · {preset.unit}
                    </span>
                    <button
                      type="button"
                      className="tool-secondary"
                      onClick={() => onUsePreset(preset)}
                    >
                      {flow.usePreset}
                    </button>
                    <button
                      type="button"
                      className="budget-icon-btn is-destructive"
                      aria-label={`${flow.removePreset}: ${preset.name}`}
                      title={flow.removePreset}
                      onClick={() => onRemovePreset(preset)}
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {item ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (item.name.trim()) onSave({ ...item, name: item.name.trim() });
          }}
        >
          <BudgetTabs
            label={initial ? bf.editorEditTitle : bf.editorAddTitle}
            active={tab}
            onChange={setTab}
            tabs={[
              { id: 'main', label: bf.editorMaterial },
              { id: 'adjust', label: flow.materialAdjustments },
            ]}
          />
          {tab === 'main' && (
            <>
              <div className="material-cost-fields">
                <label className="material-cost-name">
                  {bf.editorMaterial}
                  <input
                    required
                    data-field="name"
                    value={item.name}
                    aria-invalid={!item.name.trim() || undefined}
                    onChange={(event) =>
                      setItem({ ...item, name: event.target.value })
                    }
                  />
                </label>
                <label>
                  {bf.editorPrice}
                  <input
                    data-field="price"
                    inputMode="decimal"
                    value={item.price}
                    aria-invalid={numericInvalid(item.price, true) || undefined}
                    onChange={(event) =>
                      setItem({
                        ...item,
                        price: event.target.value,
                        // Typing a real price replaces the reference estimate.
                        priceEstimate: undefined,
                      })
                    }
                  />
                </label>
                <label>
                  {bf.editorPackageSize} ({item.unit})
                  <input
                    data-field="packageSize"
                    inputMode="decimal"
                    value={item.packageSize}
                    aria-invalid={
                      numericInvalid(item.packageSize, false) || undefined
                    }
                    onChange={(event) =>
                      setItem({
                        ...item,
                        packageSize: event.target.value,
                        priceEstimate: undefined,
                      })
                    }
                  />
                </label>
                <label>
                  {bf.editorUsed} ({usedUnit})
                  <input
                    data-field="used"
                    inputMode="decimal"
                    value={item.used}
                    aria-invalid={numericInvalid(item.used, true) || undefined}
                    onChange={(event) =>
                      setItem({ ...item, used: event.target.value })
                    }
                  />
                </label>
                {needsDensity && (
                  <label>
                    {flow.density}
                    <input
                      inputMode="decimal"
                      value={item.density ?? ''}
                      aria-invalid={
                        numericInvalid(item.density ?? '', false) || undefined
                      }
                      onChange={(event) =>
                        setItem({ ...item, density: event.target.value })
                      }
                    />
                    <small>{flow.densityHint}</small>
                  </label>
                )}
              </div>
              {item.priceEstimate && (
                <p className="budget-status-hint" role="note">
                  {bf.priceEstimateHint}
                </p>
              )}
            </>
          )}
          {tab === 'adjust' && (
            <div className="material-cost-fields">
              <label className="budget-flow-check">
                <input
                  type="checkbox"
                  checked={item.active !== false}
                  onChange={(event) =>
                    setItem({ ...item, active: event.target.checked })
                  }
                />
                <span>{flow.materialActive}</span>
              </label>
              <label>
                {flow.packageUnit}
                <select
                  value={item.unit}
                  onChange={(event) =>
                    setItem(
                      changeUnit(
                        item,
                        event.target.value as MaterialEntry['unit'],
                      ),
                    )
                  }
                >
                  {materialUnits.map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                </select>
              </label>
              <label>
                {flow.usedUnit}
                <select
                  value={usedUnit}
                  onChange={(event) =>
                    setItem({
                      ...item,
                      usedUnit: event.target.value as MaterialEntry['unit'],
                    })
                  }
                >
                  {materialUnits.map((unit) => (
                    <option key={unit}>{unit}</option>
                  ))}
                </select>
              </label>
              <label>
                {flow.materialBasis}
                <select
                  value={item.basis ?? 'job'}
                  onChange={(event) =>
                    setItem({
                      ...item,
                      basis: event.target.value as BudgetBasis,
                    })
                  }
                >
                  <option value="job">{flow.basisJob}</option>
                  <option value="piece">{flow.basisPiece}</option>
                </select>
              </label>
              <label>
                {flow.materialRole}
                <select
                  value={item.role ?? 'other'}
                  onChange={(event) =>
                    setItem({
                      ...item,
                      role: event.target.value as MaterialRole,
                    })
                  }
                >
                  {materialRoles.map((role) => (
                    <option key={role} value={role}>
                      {roleLabel(t, role)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {flow.fromLevel}
                <select
                  value={String(item.levelRank ?? 0)}
                  onChange={(event) =>
                    setItem({ ...item, levelRank: Number(event.target.value) })
                  }
                >
                  <option value="0">{flow.alwaysIncluded}</option>
                  {levels.map((level) => (
                    <option key={level.id} value={level.rank}>
                      {levelLabel(t, level)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
          {initial && (
            <button
              type="button"
              className="tool-text-action budget-complement-btn"
              disabled={!item.name.trim()}
              onClick={() =>
                onSavePreset({
                  ...item,
                  id: initial.id,
                  name: item.name.trim(),
                })
              }
            >
              {bf.savePreset}
            </button>
          )}
          <div className="studio-dialog-actions">
            {initial ? (
              <button
                type="button"
                className="budget-text-btn is-destructive"
                onClick={onRemove}
              >
                <Trash2 size={16} aria-hidden="true" /> {bf.editorRemove}
              </button>
            ) : (
              <button
                type="button"
                className="tool-text-action"
                onClick={() => setItem(null)}
              >
                {bf.editorBackToSearch}
              </button>
            )}
            <button type="button" className="tool-secondary" onClick={onClose}>
              {t.common.cancel}
            </button>
            <button type="submit" className="tool-primary">
              {initial ? bf.editorSaveChanges : bf.editorInclude}
            </button>
          </div>
        </form>
      ) : (
        <div className="studio-dialog-actions">
          <button type="button" className="tool-secondary" onClick={onClose}>
            {t.common.cancel}
          </button>
        </div>
      )}
    </StudioDialog>
  );
}

export function MaterialCosts({
  active,
  incomingMesh,
  onOpenIn3d,
}: {
  active: boolean;
  incomingMesh?: IncomingMeshHandoff;
  onOpenIn3d?: (source: {
    name: string;
    ext: 'stl';
    buffer: ArrayBuffer;
  }) => void;
}) {
  const { t, prefs } = useStudioPreferences();
  const bf = t.budgetFull;
  const flow = t.budgetFlow;
  const currency = useMemo(
    () => currencyFormatterFor(prefs.language),
    [prefs.language],
  );
  const quantityFormat = useMemo(
    () => quantityFormatterFor(prefs.language),
    [prefs.language],
  );
  const [draft, setDraft] = useState<MaterialCostDraft>(readDraft);
  const {
    materials,
    batch,
    proposal,
    stages,
    work,
    presets = [],
    archive = [],
  } = draft;
  const pending = useRef<
    Array<(current: MaterialCostDraft) => MaterialCostDraft>
  >([]);
  const writes = useRef(Promise.resolve());
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [step, setStep] = useState<'work' | 'stages' | 'materials' | 'closing'>(
    // A mesh handed off from the 3D view opens the estimator modal,
    // which lives in Materiais: land there or the modal would sit
    // invisible inside the hidden step and block the page.
    incomingMesh ? 'materials' : 'work',
  );
  const [seenIncomingMeshId, setSeenIncomingMeshId] = useState(
    incomingMesh?.id,
  );
  if (incomingMesh && incomingMesh.id !== seenIncomingMeshId) {
    setSeenIncomingMeshId(incomingMesh.id);
    setStep('materials');
  }
  const [complement, setComplement] = useState<'closing' | 'actuals'>(
    'closing',
  );
  const [profileOpen, setProfileOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [warningsOpen, setWarningsOpen] = useState(false);
  const [confirmRemoveArchive, setConfirmRemoveArchive] = useState<
    number | null
  >(null);
  const [clientComplement, setClientComplement] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [reopenedIssuedAt, setReopenedIssuedAt] = useState<
    string | undefined
  >();
  const [editor, setEditor] = useState<{
    initial: MaterialEntry | null;
  } | null>(null);
  const addTrigger = useRef<HTMLButtonElement>(null);
  const editorTrigger = useRef<HTMLButtonElement | null>(null);
  const reduceMotion = useReducedMotion();
  const notify = useStudioNotice();
  const proposalHeading = useRef<HTMLHeadingElement>(null);
  const quotePreviewHeading = useRef<HTMLHeadingElement>(null);
  const quoteDocRef = useRef<HTMLElement>(null);
  const [storageError, setStorageError] = useState(false);
  const ownedPaintIds = useOwnedPaints();
  const [bringingPaints, setBringingPaints] = useState(false);
  const [updatedInAnotherTab, setUpdatedInAnotherTab] = useState(false);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (
        event.storageArea === localStorage &&
        (event.key === materialCostDraftKey || event.key === null)
      ) {
        if (!pending.current.length) setDraft(readDraft());
        setUpdatedInAnotherTab(true);
      }
    }
    function syncLocal() {
      if (!pending.current.length) setDraft(readDraft());
    }
    window.addEventListener('storage', sync);
    window.addEventListener(budgetSyncEventName, syncLocal);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(budgetSyncEventName, syncLocal);
    };
  }, []);

  function save(change: (current: MaterialCostDraft) => MaterialCostDraft) {
    const apply = (current: MaterialCostDraft) =>
      normalizeDraft(change(normalizeDraft(current)));
    pending.current.push(apply);
    setDraft(apply);
    writes.current = writes.current.then(async () => {
      const changes = pending.current.slice();
      if (!changes.length) return;
      try {
        await updateMaterialCostDraft((current) =>
          changes.reduce((next, applyChange) => applyChange(next), current),
        );
        pending.current.splice(0, changes.length);
        if (!pending.current.length) setDraft(readDraft());
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
    });
  }

  // Single pricing source: domain/budget/quote.ts computes the screen
  // numbers, packages and the resolved proposal price from the same
  // draft, so summary, preview and export can never disagree.
  const levels = useMemo(
    () => resolveServiceLevels(draft.profile),
    [draft.profile],
  );
  const quote = computeBudgetQuote({ ...draft, levels });
  const {
    pieces,
    validPieces,
    materialsTotal,
    stagesTotal,
    extrasTotal,
    productionCost,
    sale: roundedSale,
    feeAndMarginAmount,
    valid: validQuote,
  } = quote;
  const priced = materials.map((item, index) => ({
    item,
    cost: quote.materialCosts[index],
  }));
  const clientLines = buildClientProposalLines({
    draft,
    levels,
    quote,
    t,
    currency,
  });
  const selectedLevel = findLevel(draft.profile, work);
  const includedStages = stages.filter(
    (stage) => stage.enabled && stage.levelRank <= work.selectedLevelRank,
  );
  const liveQuote = quote.resolved;
  const proposalPieces = liveQuote?.pieces;
  const proposalTotal = liveQuote?.total;
  const savedQuote = liveQuote?.source === 'saved' ? liveQuote : undefined;
  const displayedTotal = useAnimatedNumber(
    savedQuote ? savedQuote.total : validQuote ? roundedSale : undefined,
    (value) => currency.format(roundCents(value)),
  );
  const displayedUnit = useAnimatedNumber(
    savedQuote
      ? roundCents(savedQuote.total / savedQuote.pieces)
      : validQuote
        ? roundCents(roundedSale / pieces)
        : undefined,
    (value) => currency.format(roundCents(value)),
  );

  useEffect(() => {
    const doc = quoteDocRef.current;
    if (
      !doc ||
      reduceMotion ||
      prefersReducedMotion() ||
      typeof doc.animate !== 'function'
    ) {
      return;
    }
    const anim = doc.animate(
      [
        { transform: 'translateY(4px)', opacity: 0.86 },
        { transform: 'translateY(0)', opacity: 1 },
      ],
      { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    return () => {
      anim.cancel();
    };
  }, [proposal.quoteTheme, proposal.quoteAccent, reduceMotion]);

  const exportMissing = [
    !proposal.seller.trim() && bf.sellerField,
    !proposal.project.trim() && bf.projectField,
    !proposal.client.trim() && bf.clientField,
  ].filter((item): item is string => Boolean(item));
  const exportable =
    proposalTotal !== undefined &&
    proposalTotal > 0 &&
    exportMissing.length === 0;

  const effectiveIssuedAt = savedQuote
    ? draft.prepared?.savedAt
    : reopenedIssuedAt;
  const unitBreakdown =
    proposalTotal !== undefined && proposalPieces !== undefined
      ? formatUnitBreakdown(
          proposalPieces,
          proposalTotal,
          (val) => currency.format(val),
          bf.perUnitWord,
          bf.perUnitShort,
        )
      : undefined;

  const quoteExportCopy: QuoteExportCopy = {
    yourStudio: bf.yourStudio,
    // Never invent a subtitle: empty contact stays empty unless the
    // user wrote their own subtitle.
    defaultSubtitle: '',
    defaultProject: bf.defaultProject,
    notSpecified: bf.notSpecified,
    onRequest: bf.onRequest,
    docEyebrow: bf.docEyebrow,
    docTitle: bf.docTitle,
    forClient: bf.forClient,
    issuer: bf.issuer,
    validity: bf.validity,
    colService: bf.colService,
    colPieces: bf.colPieces,
    termsTitle: bf.termsTitle,
    issuedAtPrefix: bf.issuedAtPrefix,
    customOrderPrefix: bf.customOrderPrefix,
    pieceSingular: bf.pieceSingular,
    piecesPlural: bf.piecesPlural,
    perUnitWord: bf.perUnitWord,
    perUnitShort: bf.perUnitShort,
    totalInvestmentLabel: bf.totalInvestmentLabel,
    unitHeader: bf.unitHeader,
    approvedByPrefix: bf.approvedByPrefix,
    approvalDateLabel: bf.approvalDateLabel,
    generatedFooter: bf.generatedFooter,
    pageOfPages: bf.pageOfPages,
    scopeTitle: t.budgetFlow.proposalScope,
    packagesTitle: t.budgetFlow.proposalPackages,
    conditionsTitle: t.budgetFlow.proposalConditions,
    selectedLabel: t.budgetFlow.selectedPackage,
  };

  function savePreset(item: MaterialEntry) {
    const id = newMaterialId();
    save((current) => {
      const presets = current.presets ?? [];
      const identity = (entry: MaterialEntry) =>
        JSON.stringify([
          entry.name,
          entry.unit,
          entry.packageSize,
          entry.usedUnit ?? entry.unit,
          entry.density ?? '',
          entry.role ?? 'other',
        ]);
      const existing = presets.find(
        (preset) => identity(preset) === identity(item),
      );
      // A preset is the package, not this job's consumption.
      const next: MaterialEntry = {
        ...item,
        id: existing?.id ?? id,
        used: '',
        active: true,
        sourceKey: undefined,
      };
      return {
        ...current,
        presets: [
          ...presets.filter(({ id: presetId }) => presetId !== next.id),
          next,
        ],
      };
    });
    notify(bf.presetSavedNotice);
    void requestStudioPersistence();
  }

  function restoreProposal(index: number) {
    const picked = draft.archive?.[index];
    setReopenedIssuedAt(picked?.savedAt);
    save((current) => {
      const previous = current.archive?.[index];
      if (!previous) return current;
      // Archive the current draft first unless it is already in history.
      const entry = quoteEntryFromDraft(current, levels);
      const existingArchive = current.archive ?? [];
      const alreadyArchived =
        entry &&
        existingArchive.some((item) => isSameArchivedProposal(entry, item));
      const restoredMaterials = (previous.materials ?? []).map((item) => ({
        ...item,
      }));
      const restoredStages = (previous.stages ?? []).map((stage) => ({
        ...stage,
      }));
      const hasRestoredBreakdown =
        restoredMaterials.length > 0 ||
        restoredStages.length > 0 ||
        previous.work !== undefined;
      const restoredProposal: ProposalFields = {
        ...emptyMaterialCostDraft.proposal,
        ...(previous.proposal ?? {}),
        ...previous.fields,
        // Logo and profile stay with the current atelier.
        quoteLogo: current.proposal.quoteLogo,
      };
      return {
        ...current,
        materials: restoredMaterials,
        batch: previous.batch ?? String(previous.pieces),
        work: previous.work
          ? { ...previous.work }
          : workFromProfile(current.profile),
        stages: restoredStages,
        actuals: previous.actuals
          ? { ...previous.actuals }
          : { ...emptyBudgetActuals },
        prepared: hasRestoredBreakdown
          ? undefined
          : {
              pieces: previous.pieces,
              total: previous.total,
              ...(previous.savedAt ? { savedAt: previous.savedAt } : {}),
            },
        proposal: restoredProposal,
        archive:
          entry && !alreadyArchived
            ? [entry, ...existingArchive]
            : existingArchive,
      };
    });
    notify(bf.reopenedNotice);
    setArchiveOpen(false);
    requestAnimationFrame(() => proposalHeading.current?.focus());
  }

  function removeArchivedProposal(index: number) {
    save((current) => ({
      ...current,
      archive: current.archive?.filter((_, item) => item !== index) ?? [],
    }));
    notify(bf.removedNotice);
  }

  function archiveAndStartNew() {
    if (!liveQuote || liveQuote.total <= 0) return;
    const entry = quoteEntryFromDraft(draft, levels);
    const duplicate = Boolean(
      entry && archive.some((item) => isSameArchivedProposal(entry, item)),
    );
    setConfirmArchive(false);
    setReopenedIssuedAt(undefined);
    save((current) => {
      const currentEntry = quoteEntryFromDraft(current, levels);
      if (!currentEntry) return current;
      const existingArchive = current.archive ?? [];
      const alreadyArchived = existingArchive.some((item) =>
        isSameArchivedProposal(currentEntry, item),
      );
      return freshJobDraft(
        current,
        alreadyArchived ? existingArchive : [currentEntry, ...existingArchive],
      );
    });
    if (duplicate) notify(flow.duplicateArchived);
    playStudioSound('complete');
    void requestStudioPersistence();
    requestAnimationFrame(() => proposalHeading.current?.focus());
  }

  function clearCurrentBudget() {
    setConfirmClear(false);
    setReopenedIssuedAt(undefined);
    save((current) => freshJobDraft(current, current.archive));
    notify(bf.clearedNotice);
    requestAnimationFrame(() => addTrigger.current?.focus());
  }

  const hasClearableBudget =
    materials.length > 0 ||
    stages.length > 0 ||
    Boolean(savedQuote) ||
    Boolean(proposal.project.trim()) ||
    Boolean(proposal.client.trim()) ||
    Number(batch) !== 1 ||
    [
      work.setup,
      work.minimum,
      work.packaging,
      work.overhead,
      work.shipping,
      work.channelPercent,
      work.taxPercent,
      work.margin,
    ].some((value) => value.trim() !== '');

  async function exportPdf() {
    if (
      !exportable ||
      proposalPieces === undefined ||
      proposalTotal === undefined
    )
      return;
    setDownloading(true);
    setDownloadError('');
    try {
      const { downloadQuote } = await import('./download-quote');
      await downloadQuote({
        proposal,
        pieces: proposalPieces,
        totalAmount: proposalTotal,
        formatCurrency: (val) => currency.format(val),
        copy: quoteExportCopy,
        issuedAtIso: effectiveIssuedAt,
        language: prefs.language,
        details: clientLines.details,
        packages: clientLines.packages,
      });
      playStudioSound('success');
    } catch (error) {
      playStudioSound('error');
      setDownloadError(
        error instanceof RangeError ? error.message : bf.downloadPdfError,
      );
    } finally {
      setDownloading(false);
    }
  }
  async function exportImage() {
    if (
      !exportable ||
      proposalPieces === undefined ||
      proposalTotal === undefined
    )
      return;
    setDownloading(true);
    setDownloadError('');
    try {
      const { exportQuoteImage } = await import('./export-quote-image');
      await exportQuoteImage({
        proposal,
        pieces: proposalPieces,
        totalAmount: proposalTotal,
        formatCurrency: (val) => currency.format(val),
        copy: quoteExportCopy,
        issuedAtIso: effectiveIssuedAt,
        language: prefs.language,
        details: clientLines.details,
        packages: clientLines.packages,
      });
      playStudioSound('success');
    } catch (error) {
      playStudioSound('error');
      setDownloadError(
        error instanceof Error && error.message
          ? error.message
          : bf.downloadImageError,
      );
    } finally {
      setDownloading(false);
    }
  }
  async function handleLogoUpload(file: File) {
    setDownloadError('');
    try {
      const dataUrl = await normalizeLogoFile(file);
      setProposalField('quoteLogo', dataUrl);
    } catch (error) {
      playStudioSound('error');
      setDownloadError(
        error instanceof RangeError ? error.message : bf.logoError,
      );
    }
  }
  async function bringMyPaints() {
    if (ownedPaintIds.size === 0) {
      notify(flow.myPaintsNone);
      return;
    }
    setBringingPaints(true);
    try {
      const [{ loadCatalog }, owned] = await Promise.all([
        import('../../infrastructure/catalog-loader'),
        import('../../infrastructure/use-owned-paints'),
      ]);
      const { paints } = await loadCatalog();
      owned.migrateAllPaintSelections(paints);
      const mine = owned.resolveOwnedPaints(
        paints,
        new Set(owned.readOwnedPaintIds()),
        owned.readEffectiveCustomPaints(),
      );
      if (!mine.length) {
        notify(flow.myPaintsNone);
        return;
      }
      const { added, estimated } = await addPaintsToBudgetDraft(mine);
      notify(
        added === 0
          ? flow.myPaintsAlreadyThere
          : formatMessage(
              estimated > 0
                ? t.wishlist.sentToBudgetEstimateNotice
                : flow.myPaintsAdded,
              { count: added },
            ),
      );
    } catch {
      notify(t.wishlist.sendToBudgetError, true);
    } finally {
      setBringingPaints(false);
    }
  }

  function setProposalField(key: keyof ProposalFields, value: string) {
    save((current) => ({
      ...current,
      proposal: { ...current.proposal, [key]: value },
    }));
  }

  function closeEditor() {
    setEditor(null);
    requestAnimationFrame(() => {
      const target = editorTrigger.current?.isConnected
        ? editorTrigger.current
        : addTrigger.current;
      target?.focus({ preventScroll: true });
    });
  }

  function commitMaterial(value: MaterialValues) {
    const initial = editor?.initial;
    if (initial) {
      const keys = [
        'name',
        'unit',
        'packageSize',
        'price',
        'used',
        'includeInQuote',
        'priceEstimate',
        'active',
        'basis',
        'role',
        'usedUnit',
        'density',
        'levelRank',
        'sourceKey',
      ] as const;
      const patch = Object.fromEntries(
        keys
          .filter((key) => value[key] !== initial[key])
          .map((key) => [key, value[key]]),
      );
      save((current) => ({
        ...current,
        materials: current.materials.map((item) =>
          item.id === initial.id ? { ...item, ...patch } : item,
        ),
      }));
    } else {
      const id = newMaterialId();
      save((current) => ({
        ...current,
        materials: [...current.materials, { ...value, id }],
      }));
    }
    closeEditor();
  }

  const hasAnything =
    materials.length > 0 ||
    stages.length > 0 ||
    validQuote ||
    Boolean(savedQuote);
  const hasCalcDetails =
    (quote.activeMaterialCount > 0 &&
      validPieces &&
      quote.complete &&
      materialsTotal > 0) ||
    (quote.activeStageCount > 0 && stagesTotal > 0) ||
    extrasTotal > 0 ||
    (validQuote && feeAndMarginAmount > 0) ||
    quote.minimumAdjustment > 0 ||
    quote.shippingCharge > 0 ||
    quote.effectiveHumanHourly !== undefined ||
    quote.marginPerHumanHour !== undefined ||
    quote.actual.entered;
  const nonStageInvalid = quote.invalidFields.filter(
    (field) => !field.startsWith('stage:'),
  );
  const headerLine = [proposal.contact.trim(), proposal.subtitle.trim()]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="tool-page quote-page">
      <div className="budget-page-head">
        <a
          className="budget-back-link"
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigateStudio('/');
          }}
        >
          <ArrowLeft size={20} aria-hidden="true" /> {t.nav.home}
        </a>
        <StudioHeading
          title={t.pages.budget.title}
          description={t.pages.budget.description}
          guide={t.guides.budget}
        />
      </div>
      {storageError && <p role="status">{bf.storageError}</p>}
      {updatedInAnotherTab && !storageError && (
        <p role="status">{bf.otherTabHint}</p>
      )}
      {!profileOpen && (
        <div className="budget-steps-nav">
          <BudgetTabs
            numbered
            label={flow.flowTitle}
            active={step}
            onChange={setStep}
            tabs={[
              { id: 'work', label: flow.stepWork },
              { id: 'stages', label: flow.stepStages },
              { id: 'materials', label: flow.stepMaterials },
              { id: 'closing', label: flow.stepClosing },
            ]}
          />
        </div>
      )}
      <div className="material-cost-workbench">
        <div
          className={
            profileOpen ? 'budget-workspace is-profile' : 'budget-workspace'
          }
        >
          {profileOpen && (
            <ProfileSection draft={draft} save={save} currency={currency} />
          )}
          <div className="budget-step-panel" hidden={step !== 'work'}>
            <ServiceFlowSection
              draft={draft}
              levels={levels}
              quote={quote}
              save={save}
              currency={currency}
              part="work"
            />
          </div>
          <div className="budget-step-panel" hidden={step !== 'stages'}>
            <ServiceFlowSection
              draft={draft}
              levels={levels}
              quote={quote}
              save={save}
              currency={currency}
              part="stages"
            />
          </div>

          {(() => {
            const kitItems = priced.filter(
              ({ item }) =>
                item.name.startsWith('Kit essencial · ') &&
                (item.priceEstimate || !item.price.trim()),
            );
            if (!kitItems.length) return null;
            return (
              <section
                className="tool-surface budget-kit-panel budget-step-panel"
                hidden={step !== 'materials'}
                aria-labelledby="budget-kit-title"
              >
                <h2 id="budget-kit-title">Do kit essencial</h2>
                <p className="budget-status-hint">
                  Estes itens vieram do checklist da Academia e entraram como
                  materiais deste trabalho, ainda sem preço. Enquanto não
                  tiverem preço, não entram no total.
                </p>
                <ul className="budget-kit-list">
                  {kitItems.map(({ item }) => (
                    <li key={item.id}>
                      {item.name.replace('Kit essencial · ', '')} · sem preço
                      ainda
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="tool-secondary budget-kit-fill"
                  aria-haspopup="dialog"
                  onClick={(event) => {
                    editorTrigger.current = event.currentTarget;
                    setEditor({ initial: kitItems[0]!.item });
                  }}
                >
                  Preencher preços
                </button>
              </section>
            );
          })()}

          <section
            className="tool-surface material-cost-list budget-step-panel"
            hidden={step !== 'materials'}
            aria-labelledby="material-cost-items"
          >
            <h2 id="material-cost-items">{t.budget.itemsTitle}</h2>
            {!materials.length && (
              <p className="budget-empty-banner">{flow.noMaterials}</p>
            )}
            {priced.length > 0 && (
              <div className="budget-items-stack">
                {priced
                  .filter(
                    ({ item }) =>
                      !(
                        item.name.startsWith('Kit essencial · ') &&
                        (item.priceEstimate || !item.price.trim())
                      ),
                  )
                  .map(({ item, cost }, index) => {
                    const name =
                      item.name.trim() || `${bf.editorMaterial} ${index + 1}`;
                    const status = describeMaterialStatus(
                      item,
                      cost,
                      draft,
                      t,
                      currency,
                      quantityFormat,
                    );
                    return (
                      <motion.fieldset
                        className="material-cost-item"
                        data-incomplete={status.complete ? undefined : 'true'}
                        key={item.id}
                        initial={reduceMotion ? false : { opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.14 }}
                      >
                        <legend className="sr-only">{name}</legend>
                        <div className="budget-row-heading">
                          <div className="budget-row-info">
                            <strong>{name}</strong>
                            <small
                              className={
                                status.complete
                                  ? undefined
                                  : 'budget-item-pending'
                              }
                            >
                              {status.detail}
                              {(item.role ?? 'other') !== 'other' &&
                                ` · ${roleLabel(t, item.role ?? 'other')}`}
                              {item.basis === 'piece' &&
                                ` · ${flow.basisPiece}`}
                              {item.priceEstimate && (
                                <span title={bf.priceEstimateHint}>
                                  {' · '}
                                  {bf.priceEstimateBadge}
                                </span>
                              )}
                              {cost !== undefined &&
                                validPieces &&
                                pieces > 1 && (
                                  <span>
                                    {' '}
                                    · {currency.format(cost / pieces)}/
                                    {bf.pieceSingular}
                                  </span>
                                )}
                            </small>
                          </div>
                          <span
                            className={
                              status.complete
                                ? 'budget-item-cost'
                                : 'budget-item-cost is-pending'
                            }
                          >
                            {status.priceText}
                          </span>
                          <button
                            type="button"
                            className="budget-icon-btn"
                            aria-haspopup="dialog"
                            aria-label={formatMessage(bf.editItemAria, {
                              name,
                            })}
                            title={
                              status.complete
                                ? bf.editSupply
                                : bf.completeSupply
                            }
                            onClick={(event) => {
                              editorTrigger.current = event.currentTarget;
                              setEditor({ initial: item });
                            }}
                          >
                            <MoreHorizontal size={18} aria-hidden="true" />
                          </button>
                        </div>
                      </motion.fieldset>
                    );
                  })}
              </div>
            )}
            <div className="budget-material-actions">
              <MeshEstimator
                incomingMesh={incomingMesh}
                onOpenIn3d={onOpenIn3d}
                estimateLines={materials
                  .map((item) => item.sourceKey)
                  .filter((key): key is string => Boolean(key))}
                onApply={(estimate, meshName, basis) => {
                  if (
                    !Number.isFinite(estimate.amount) ||
                    estimate.amount <= 0
                  ) {
                    return;
                  }
                  const sourceKey =
                    estimate.technology === 'resin'
                      ? 'mesh:resin'
                      : 'mesh:filament';
                  setReopenedIssuedAt(undefined);
                  save((current) => {
                    const used = canonicalBudgetNumber(estimate.amount);
                    const existingIndex = current.materials.findIndex(
                      (item) => item.sourceKey === sourceKey,
                    );
                    // Prefer the user's own compatible preset over the
                    // reference estimate; never invent a density to force
                    // a mass/volume conversion.
                    const preset = (current.presets ?? []).find((item) => {
                      if ((item.role ?? 'other') !== 'printing') return false;
                      if (!item.price.trim() || item.priceEstimate)
                        return false;
                      if (item.unit === estimate.unit) return true;
                      const density = parseBudgetNumber(item.density ?? '');
                      return (
                        units[item.unit][0] !== 'count' &&
                        Number.isFinite(density) &&
                        density > 0
                      );
                    });
                    const pricedFields = preset
                      ? {
                          name: preset.name,
                          unit: preset.unit,
                          price: preset.price,
                          packageSize: preset.packageSize,
                          density: preset.density ?? '',
                          priceEstimate: undefined,
                        }
                      : {
                          name: meshName
                            ? `${estimate.defaultName} (${meshName})`
                            : estimate.defaultName,
                          unit: estimate.unit,
                          price: estimate.estimatedPrice,
                          packageSize: estimate.packageSize,
                          density: '',
                          priceEstimate: true as const,
                        };
                    const nextMaterials =
                      existingIndex >= 0
                        ? current.materials.map((item, index) => {
                            if (index !== existingIndex) return item;
                            const keepUserPrice =
                              item.price.trim() !== '' && !item.priceEstimate;
                            return {
                              ...item,
                              ...(keepUserPrice
                                ? {}
                                : {
                                    name: pricedFields.name,
                                    unit: pricedFields.unit,
                                    price: pricedFields.price,
                                    packageSize: pricedFields.packageSize,
                                    density: pricedFields.density,
                                    priceEstimate: pricedFields.priceEstimate,
                                  }),
                              used,
                              usedUnit: estimate.unit,
                              basis,
                              role: 'printing' as const,
                              active: true,
                              levelRank: item.levelRank ?? 10,
                              sourceKey,
                            };
                          })
                        : [
                            ...current.materials,
                            {
                              id: newMaterialId(),
                              ...pricedFields,
                              used,
                              usedUnit: estimate.unit,
                              basis,
                              role: 'printing' as const,
                              active: true,
                              includeInQuote: true as const,
                              levelRank: 10,
                              sourceKey,
                            },
                          ];
                    return {
                      ...current,
                      materials: nextMaterials,
                      proposal: current.proposal.project.trim()
                        ? current.proposal
                        : { ...current.proposal, project: meshName },
                    };
                  });
                  notify(t.meshEstimator.appliedNotice);
                }}
              />
              <button
                type="button"
                className="tool-secondary budget-bring-paints"
                disabled={bringingPaints}
                onClick={() => void bringMyPaints()}
              >
                {flow.bringMyPaints}
                {ownedPaintIds.size > 0 ? ` (${ownedPaintIds.size})` : ''}
              </button>
              <button
                type="button"
                className="tool-primary"
                ref={addTrigger}
                aria-haspopup="dialog"
                onClick={(event) => {
                  editorTrigger.current = event.currentTarget;
                  setEditor({ initial: null });
                }}
              >
                {t.budget.addSupply}
              </button>
            </div>
          </section>

          <section
            className="tool-surface quote-editor budget-step-panel"
            aria-labelledby="quote-editor-title"
            hidden={step !== 'work'}
          >
            <h2 id="quote-editor-title" ref={proposalHeading} tabIndex={-1}>
              {bf.clientCardTitle}
            </h2>
            {/* Principal: who sells, who buys, what it is. Logo, contact,
                validity and terms are complement, collapsed by name. */}
            <div className="quote-expenses">
              <label>
                {bf.sellerField}
                <input
                  type="text"
                  value={proposal.seller}
                  onChange={(event) =>
                    setProposalField('seller', event.target.value)
                  }
                />
              </label>
              <label>
                {bf.clientField}
                <input
                  type="text"
                  value={proposal.client}
                  onChange={(event) =>
                    setProposalField('client', event.target.value)
                  }
                />
              </label>
              <label className="quote-field-wide">
                {bf.projectField}
                <input
                  type="text"
                  value={proposal.project}
                  onChange={(event) =>
                    setProposalField('project', event.target.value)
                  }
                />
              </label>
            </div>
            <button
              type="button"
              className="tool-secondary budget-client-complement"
              aria-haspopup="dialog"
              onClick={() => setClientComplement(true)}
            >
              {[bf.logoLabel, bf.contactField, bf.validityField]
                .map((label) => label.replace(/\s*\([^)]*\)\s*$/, ''))
                .join(', ')}
            </button>
            {clientComplement && (
              <BudgetDialog
                title={bf.clientCardTitle}
                closeLabel={t.common.close}
                onClose={() => setClientComplement(false)}
              >
                <div className="quote-expenses">
                  <div className="quote-logo-actions">
                    <span className="quote-logo-preview" aria-hidden="true">
                      {proposal.quoteLogo ? (
                        <img src={proposal.quoteLogo} alt="" />
                      ) : (
                        studioInitials(proposal.seller.trim() || 'OR')
                      )}
                    </span>
                    <label className="image-upload is-loaded quote-logo-upload">
                      <span className="image-upload-badge" aria-hidden="true">
                        <Upload size={15} />
                      </span>
                      <strong>
                        {proposal.quoteLogo ? bf.changeLogo : bf.uploadLogo}
                      </strong>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        aria-label={
                          proposal.quoteLogo ? bf.changeLogo : bf.uploadLogo
                        }
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) void handleLogoUpload(file);
                          event.target.value = '';
                        }}
                      />
                    </label>
                    {proposal.quoteLogo && (
                      <button
                        type="button"
                        className="budget-text-btn is-destructive"
                        onClick={() => setProposalField('quoteLogo', '')}
                      >
                        {bf.removeLogo}
                      </button>
                    )}
                  </div>
                  <label>
                    {bf.subtitleField}
                    <input
                      type="text"
                      value={proposal.subtitle}
                      placeholder={bf.defaultSubtitle}
                      onChange={(event) =>
                        setProposalField('subtitle', event.target.value)
                      }
                    />
                  </label>
                  <label>
                    {bf.contactField}
                    <input
                      type="text"
                      value={proposal.contact}
                      onChange={(event) =>
                        setProposalField('contact', event.target.value)
                      }
                    />
                  </label>
                  <label>
                    {bf.validityField}
                    <input
                      type="date"
                      lang={prefs.language === 'pt' ? 'pt-BR' : prefs.language}
                      value={proposal.validity}
                      onChange={(event) =>
                        setProposalField('validity', event.target.value)
                      }
                    />
                  </label>
                </div>
              </BudgetDialog>
            )}
          </section>

          {!hasAnything && step === 'work' && (
            <div className="budget-empty-state">
              <Palette size={24} aria-hidden="true" />
              <h2>{bf.emptyQuoteHint}</h2>
              <p>{flow.noStages}</p>
              <button
                type="button"
                className="tool-primary budget-empty-action"
                onClick={() => setStep('stages')}
              >
                {flow.presetLabel}
              </button>
            </div>
          )}

          <div
            className="budget-step-panel budget-closing-wrap"
            hidden={step !== 'closing'}
          >
            {complement === 'closing' ? (
              <ClosingSection
                draft={draft}
                quote={quote}
                save={save}
                terms={proposal.terms}
                onTermsChange={(value) => setProposalField('terms', value)}
                onOpenProfile={() => setProfileOpen(true)}
              >
                <h2 id="budget-closing-step-title">{flow.stepClosing}</h2>
                <BudgetTabs
                  label={flow.stepClosing}
                  active={complement}
                  onChange={setComplement}
                  tabs={[
                    { id: 'closing', label: flow.closingTitle },
                    { id: 'actuals', label: flow.actualTitle },
                  ]}
                />
              </ClosingSection>
            ) : (
              <section
                className="tool-surface budget-flow"
                aria-labelledby="budget-closing-step-title"
              >
                <h2 id="budget-closing-step-title">{flow.stepClosing}</h2>
                <BudgetTabs
                  label={flow.stepClosing}
                  active={complement}
                  onChange={setComplement}
                  tabs={[
                    { id: 'closing', label: flow.closingTitle },
                    { id: 'actuals', label: flow.actualTitle },
                  ]}
                />
                <ActualsSection
                  draft={draft}
                  quote={quote}
                  save={save}
                  currency={currency}
                />
              </section>
            )}
          </div>
        </div>

        <aside className="budget-output-rail">
          <section
            className="tool-surface material-cost-total"
            aria-labelledby="material-cost-total"
          >
            <h2 id="material-cost-total">{flow.internalTitle}</h2>
            <p className="budget-total-label">
              {savedQuote ? bf.savedPriceLabel : bf.finalPriceLabel}
            </p>
            <p
              className="budget-total-value"
              aria-live="polite"
              data-ready={validQuote || savedQuote ? 'true' : 'false'}
            >
              {validQuote || savedQuote ? displayedTotal : '—'}
            </p>
            {step === 'closing' &&
              (savedQuote
                ? savedQuote.pieces > 1
                : validPieces && pieces > 1) && (
                <dl className="budget-summary-lines">
                  <div>
                    <dt>{bf.finalPerPieceLabel}</dt>
                    <dd>{displayedUnit}</dd>
                  </div>
                </dl>
              )}
            <dl className="budget-summary-lines">
              <div>
                <dt>{bf.totalCost}</dt>
                <dd>
                  {validQuote && !savedQuote && productionCost > 0
                    ? currency.format(productionCost)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>
                  {flow.humanHours}
                  {quote.machineHours > 0 ? (
                    <small>
                      {flow.machineHours} {quote.machineHours}h
                    </small>
                  ) : !hasAnything ? (
                    <small>Sem etapas nem materiais ainda</small>
                  ) : null}
                </dt>
                <dd>
                  {hasAnything && quote.humanHours + quote.machineHours > 0
                    ? `${quote.humanHours}h`
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>
                  {flow.depositAmount}
                  <small>
                    {work.depositEnabled
                      ? `${work.depositPercent}% para começar`
                      : flow.balanceTerms}
                  </small>
                </dt>
                <dd>
                  {work.depositEnabled && quote.depositAmount > 0
                    ? currency.format(quote.depositAmount)
                    : '—'}
                </dd>
              </div>
              <div>
                <dt>
                  Saldo na entrega
                  <small>
                    {work.depositEnabled
                      ? `${work.depositPercent}% na entrega`
                      : flow.balanceTerms}
                  </small>
                </dt>
                <dd>
                  {work.depositEnabled && quote.depositAmount > 0
                    ? currency.format(quote.balanceAmount)
                    : '—'}
                </dd>
              </div>
              {step === 'closing' &&
                hasAnything &&
                !savedQuote &&
                hasCalcDetails && (
                  <>
                    {quote.activeMaterialCount > 0 &&
                      validPieces &&
                      quote.complete &&
                      materialsTotal > 0 && (
                        <>
                          <div>
                            <dt>{bf.materialsSubtotal}</dt>
                            <dd>{currency.format(materialsTotal)}</dd>
                          </div>
                          {pieces > 1 && (
                            <div>
                              <dt>{bf.materialsPerPieceLabel}</dt>
                              <dd>
                                {currency.format(materialsTotal / pieces)}
                              </dd>
                            </div>
                          )}
                        </>
                      )}
                    {quote.activeStageCount > 0 && stagesTotal > 0 && (
                      <div>
                        <dt>{flow.stageSubtotal}</dt>
                        <dd>{currency.format(stagesTotal)}</dd>
                      </div>
                    )}
                    {extrasTotal > 0 && (
                      <div>
                        <dt>{flow.extrasSubtotal}</dt>
                        <dd>{currency.format(extrasTotal)}</dd>
                      </div>
                    )}
                    {validQuote && feeAndMarginAmount > 0 && (
                      <div>
                        <dt>{flow.channelTaxMargin}</dt>
                        <dd>{currency.format(feeAndMarginAmount)}</dd>
                      </div>
                    )}
                    {quote.minimumAdjustment > 0 && (
                      <div>
                        <dt>{flow.minimumAdjustment}</dt>
                        <dd>{currency.format(quote.minimumAdjustment)}</dd>
                      </div>
                    )}
                    {quote.shippingCharge > 0 && (
                      <div>
                        <dt>{flow.shippingCharge}</dt>
                        <dd>{currency.format(quote.shippingCharge)}</dd>
                      </div>
                    )}
                  </>
                )}
              {step === 'closing' && (
                <>
                  <div>
                    <dt>{flow.effectiveHourly}</dt>
                    <dd>
                      {quote.effectiveHumanHourly !== undefined
                        ? currency.format(quote.effectiveHumanHourly)
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{flow.marginPerHour}</dt>
                    <dd>
                      {quote.marginPerHumanHour !== undefined
                        ? currency.format(quote.marginPerHumanHour)
                        : '—'}
                    </dd>
                  </div>
                </>
              )}
            </dl>
            {savedQuote && (
              <p className="budget-status-hint">{bf.savedQuoteHint}</p>
            )}
            {quote.complete &&
              quote.invalidFields.length === 0 &&
              !validQuote &&
              !savedQuote &&
              hasAnything && (
                <p className="budget-status-hint is-pending">
                  {bf.minTotalHint}
                </p>
              )}
          </section>

          {!hasAnything && (
            <p className="budget-alert" role="status">
              <Info size={20} aria-hidden="true" />
              <span>{bf.emptyQuoteHint}</span>
            </p>
          )}
          {quote.warnings.length > 0 &&
            (() => {
              const priceWarnings = quote.warnings.filter((warning) =>
                [
                  'estimated-price',
                  'zero-material',
                  'packaging-duplicate',
                  'consumable-overhead-duplicate',
                  'machine-consumable-duplicate',
                  'stage-material-duplicate',
                  'failure-without-base',
                  'failure-high',
                  'gross-up-high',
                  'shipping-external',
                ].includes(warning),
              );
              const otherWarnings = quote.warnings.filter(
                (warning) => !priceWarnings.includes(warning),
              );
              const visible = warningsOpen ? quote.warnings : priceWarnings;
              return (
                <>
                  {visible.map((warning) => (
                    <p className="budget-alert" role="status" key={warning}>
                      <Info size={20} aria-hidden="true" />
                      <span>{warningText(t, warning)}</span>
                    </p>
                  ))}
                  {otherWarnings.length > 0 && (
                    <button
                      type="button"
                      className="budget-text-action"
                      aria-expanded={warningsOpen}
                      onClick={() => setWarningsOpen((open) => !open)}
                    >
                      {`${flow.warningsTitle} (${otherWarnings.length})`}
                    </button>
                  )}
                </>
              );
            })()}
          {nonStageInvalid.length > 0 && hasAnything && (
            <p className="budget-alert" role="status">
              <Info size={20} aria-hidden="true" />
              <span>
                {flow.invalidTitle}:{' '}
                {[
                  ...new Set(
                    nonStageInvalid.map((field) =>
                      invalidFieldLabel(t, field, stages),
                    ),
                  ),
                ].join(', ')}
                .
              </span>
            </p>
          )}

          <section className="quote-proposal" aria-label={bf.previewExportAria}>
            <h2
              id="quote-preview-heading"
              className="sr-only"
              ref={quotePreviewHeading}
              tabIndex={-1}
            >
              {bf.previewTitle}
            </h2>
            {!hasAnything ? (
              <div className="quote-empty-preview">
                <p className="quote-empty-eyebrow">{bf.docEyebrow}</p>
                <h3>{bf.previewTitle}</h3>
                <p>{bf.emptyQuoteHint}</p>
                <p className="quote-empty-total-label">
                  {bf.totalInvestmentLabel}
                </p>
                <p className="quote-empty-total">—</p>
              </div>
            ) : (
              <article
                ref={quoteDocRef}
                className="quote-document"
                data-theme={
                  (proposal.quoteTheme || 'editorial') as QuoteThemeId
                }
                style={
                  {
                    '--quote-accent': proposal.quoteAccent || '#ff6b4a',
                  } as CSSProperties
                }
                aria-label={bf.previewAria}
              >
                <header className="quote-doc-banner">
                  <div className="quote-doc-brand">
                    {proposal.quoteLogo ? (
                      <img
                        className="quote-doc-logo"
                        src={proposal.quoteLogo}
                        alt=""
                      />
                    ) : (
                      <span className="quote-doc-monogram" aria-hidden="true">
                        {studioInitials(proposal.seller.trim() || 'OR')}
                      </span>
                    )}
                    <div>
                      <strong>{proposal.seller.trim() || bf.yourStudio}</strong>
                      {headerLine && <span>{headerLine}</span>}
                    </div>
                  </div>
                  <div className="quote-doc-title">
                    <small>{bf.docEyebrow}</small>
                    <h3>{bf.docTitle}</h3>
                  </div>
                </header>
                <div className="quote-doc-meta">
                  <div>
                    <small>{bf.forClient}</small>
                    <strong>{proposal.client.trim() || bf.notSpecified}</strong>
                  </div>
                  <div>
                    <small>{bf.issuer}</small>
                    <strong>{proposal.seller.trim() || bf.yourStudio}</strong>
                  </div>
                  <div>
                    <small>{bf.validity}</small>
                    <strong>
                      {proposal.validity
                        ? proposal.validity.split('-').reverse().join('/')
                        : bf.onRequest}
                    </strong>
                  </div>
                </div>
                <table>
                  <thead>
                    <tr>
                      <th>{bf.colService}</th>
                      <th>{bf.colPieces}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>
                        <strong>
                          {proposal.project.trim() || bf.defaultProject}
                        </strong>
                        <small>
                          {flow.serviceLevel}: {levelLabel(t, selectedLevel)}
                          {proposalPieces !== undefined &&
                            ` · ${proposalPieces} ${proposalPieces === 1 ? bf.pieceSingular : bf.piecesPlural}`}
                        </small>
                      </td>
                      <td>{proposalPieces ?? '—'}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="quote-doc-scope">
                  <h4>{flow.proposalScope}</h4>
                  <p>{levelInclusion(t, selectedLevel)}</p>
                  {includedStages.length > 0 && (
                    <ul>
                      {includedStages.map((stage) => (
                        <li key={stage.id}>{stageLabel(t, stage)}</li>
                      ))}
                    </ul>
                  )}
                </div>
                {work.compareLevels && clientLines.packages ? (
                  <div className="quote-doc-packages">
                    <h4>{flow.proposalPackages}</h4>
                    <ul>
                      {clientLines.packages.map((pkg) => (
                        <li
                          key={pkg.label}
                          data-selected={pkg.selected || undefined}
                        >
                          <span>
                            {pkg.label}
                            {pkg.selected && ` · ${flow.selectedPackage}`}
                          </span>
                          <strong>{currency.format(pkg.total)}</strong>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                <div className="quote-doc-total-box">
                  <div>
                    <small>{bf.totalInvestmentLabel}</small>
                    <strong>
                      {proposalTotal === undefined
                        ? currency.format(0)
                        : currency.format(proposalTotal)}
                    </strong>
                    {unitBreakdown?.summaryLine && (
                      <span>{unitBreakdown.summaryLine}</span>
                    )}
                  </div>
                </div>
                {(clientLines.conditionLines.length > 0 || proposal.terms) && (
                  <div className="quote-doc-terms">
                    <h4>{flow.proposalConditions}</h4>
                    {clientLines.conditionLines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                    {proposal.terms && <p>{proposal.terms}</p>}
                  </div>
                )}
                <footer className="quote-doc-signature">
                  <span>
                    {proposal.client.trim()
                      ? `${bf.forClient} · ${proposal.client.trim()}`
                      : bf.forClient}
                  </span>
                  <span>{bf.signatureDatePlaceholder}</span>
                </footer>
              </article>
            )}
          </section>
        </aside>
      </div>

      {/* Ações da etapa + Complemento: largura total abaixo das colunas,
          como no Figma fechado. Preview acima fica congelado. */}
      {!profileOpen && step !== 'closing' && (
        <section
          className="tool-surface budget-step-actions"
          aria-label="Ações da etapa"
        >
          {step === 'work' && !hasAnything && (
            <button
              type="button"
              className="tool-secondary budget-action-outline"
              onClick={() => setStep('stages')}
            >
              Iniciar trabalho
            </button>
          )}
          {step === 'work' && hasAnything && (
            <>
              <button
                type="button"
                className="tool-secondary"
                onClick={() => setStep('materials')}
              >
                Revisar materiais
              </button>
              <button
                type="button"
                className="tool-primary"
                onClick={() => setStep('stages')}
              >
                Continuar para etapas
              </button>
            </>
          )}
          {step === 'stages' && (
            <button
              type="button"
              className="tool-secondary"
              onClick={() => setStep('materials')}
            >
              Revisar materiais
            </button>
          )}
          {step === 'materials' && (
            <>
              <button
                type="button"
                className="tool-secondary"
                onClick={() => setStep('stages')}
              >
                Voltar para etapas
              </button>
              <button
                type="button"
                className="tool-primary"
                onClick={() => setStep('closing')}
              >
                Continuar para o fechamento
              </button>
            </>
          )}
        </section>
      )}
      {profileOpen && (
        <section
          className="tool-surface budget-step-actions"
          aria-label="Ações da etapa"
        >
          <button
            type="button"
            className="tool-secondary"
            onClick={() => {
              setProfileOpen(false);
              setStep('materials');
            }}
          >
            Revisar materiais
          </button>
        </section>
      )}
      {!profileOpen && step === 'closing' && (
        <section
          className="tool-surface budget-appearance-panel"
          aria-labelledby="budget-appearance-title"
        >
          <div className="budget-appearance-head">
            <h2 id="budget-appearance-title">Aparência da proposta</h2>
            <div
              className="quote-theme-pills budget-appearance-segmented"
              role="group"
              aria-label={bf.themeLabel}
            >
              {quoteThemes.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={
                    (proposal.quoteTheme || 'editorial') === item.id
                  }
                  onClick={() => setProposalField('quoteTheme', item.id)}
                >
                  {bf.themes[item.id] ?? item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="budget-closing-actions">
            <button
              type="button"
              className="tool-secondary"
              onClick={() => setStep('materials')}
            >
              Revisar materiais
            </button>
            <button
              type="button"
              className="tool-secondary"
              aria-expanded={exportOpen}
              onClick={() => setExportOpen((open) => !open)}
            >
              Exportar proposta
            </button>
            <button
              type="button"
              className="tool-primary"
              disabled={!exportable || downloading}
              onClick={() => void exportPdf()}
            >
              {downloading ? bf.savingAction : 'Enviar proposta'}
            </button>
          </div>
          {exportOpen && (
            <div className="budget-export-options">
              <div className="budget-export-accent">
                <span className="budget-appearance-label">
                  {bf.accentLabel} ·{' '}
                  {quoteAccents.find(
                    (item) => item.hex === (proposal.quoteAccent || '#ff6b4a'),
                  )?.label ?? ''}
                </span>
                <div
                  className="quote-accent-dots"
                  role="group"
                  aria-label={bf.accentLabel}
                >
                  {quoteAccents.map((item) => (
                    <button
                      key={item.hex}
                      type="button"
                      title={item.label}
                      aria-label={formatMessage(bf.accentColorAria, {
                        name: item.label,
                      })}
                      aria-pressed={
                        (proposal.quoteAccent || '#ff6b4a') === item.hex
                      }
                      style={{ background: item.hex }}
                      onClick={() => setProposalField('quoteAccent', item.hex)}
                    />
                  ))}
                </div>
              </div>
              {effectiveIssuedAt && (
                <p className="budget-status-hint">
                  {formatMessage(bf.savedDateHint, {
                    date: formatQuoteIssueDate(
                      effectiveIssuedAt,
                      prefs.language,
                    ),
                  })}
                </p>
              )}
              {!exportable && exportMissing.length > 0 && (
                <p className="budget-status-hint is-pending" role="status">
                  {formatMessage(flow.exportMissing, {
                    items: exportMissing.join(', '),
                  })}
                </p>
              )}
              <div className="budget-export-grid">
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!exportable || downloading}
                  onClick={() => void exportPdf()}
                >
                  {downloading ? bf.savingAction : bf.downloadPdf}
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!exportable || downloading}
                  onClick={() => void exportImage()}
                >
                  {bf.exportWhatsapp}
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!exportable}
                  onClick={() => window.print()}
                >
                  {bf.printPdf}
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={proposalTotal === undefined || proposalTotal <= 0}
                  onClick={() => setConfirmArchive(true)}
                >
                  {bf.saveProposal}
                </button>
              </div>
              {downloadError && <p role="alert">{downloadError}</p>}
            </div>
          )}
        </section>
      )}
      <section
        className="tool-surface budget-complement"
        aria-labelledby="budget-complement-title"
      >
        <h2 id="budget-complement-title">Complemento</h2>
        <div className="budget-complement-grid">
          <div className="budget-complement-row">
            <span>Propostas anteriores</span>
            <button
              type="button"
              className="tool-secondary"
              aria-haspopup="dialog"
              aria-label={`Abrir: ${formatMessage(bf.archiveSummary, {
                count: archive.length,
              })}`}
              disabled={archive.length === 0}
              onClick={() => setArchiveOpen(true)}
            >
              Abrir
            </button>
          </div>
          <div className="budget-complement-row">
            <span>{flow.profileTitle}</span>
            <button
              type="button"
              className="tool-secondary"
              aria-label={`Abrir: ${flow.profileTitle}`}
              onClick={() => setProfileOpen(true)}
            >
              Abrir
            </button>
          </div>
          <div className="budget-complement-row">
            <span>Backup</span>
            <a
              className="tool-secondary budget-complement-link"
              href="/meu-atelie?secao=backup"
              aria-label={`Abrir: ${t.shortcuts.backup.title}`}
              onClick={(event) => {
                event.preventDefault();
                navigateStudio('/meu-atelie?secao=backup');
              }}
            >
              Abrir
            </a>
          </div>
          <div className="budget-complement-row">
            <span>{bf.clearBudget}</span>
            <button
              type="button"
              className="tool-secondary"
              aria-label={bf.clearBudget}
              disabled={!hasClearableBudget}
              onClick={() => setConfirmClear(true)}
            >
              Limpar
            </button>
          </div>
        </div>
      </section>
      {(validQuote || savedQuote) && (
        <div className="budget-total-bar">
          <span>
            <small>
              {savedQuote ? bf.savedPriceLabel : bf.finalPriceLabel}
            </small>
            <strong>{displayedTotal}</strong>
          </span>
          <button
            type="button"
            className="tool-primary"
            onClick={() => quotePreviewHeading.current?.focus()}
          >
            {t.budget.previewShortcut}
          </button>
        </div>
      )}
      {archiveOpen && archive.length > 0 && (
        <BudgetDialog
          title={formatMessage(bf.archiveSummary, {
            count: archive.length,
          })}
          closeLabel={t.common.close}
          onClose={() => setArchiveOpen(false)}
        >
          <ul className="quote-archive-list">
            {archive.map((entry, index) => {
              const actualTotal = parseBudgetNumber(
                entry.actuals?.totalCost ?? '',
              );
              const actualHours = entry.actuals?.hours ?? '';
              const hasActual =
                Number.isFinite(actualTotal) || actualHours.trim() !== '';
              return (
                <li key={index}>
                  <span>
                    {entry.fields.project || bf.unnamedProject} ·{' '}
                    {currency.format(roundCents(entry.total))}
                    {hasActual && (
                      <small className="budget-archive-actual">
                        {bf.finalPriceLabel}:{' '}
                        {currency.format(roundCents(entry.total))}
                        {Number.isFinite(actualTotal) &&
                          ` · ${flow.actualTotal}: ${currency.format(actualTotal)} · ${flow.variance}: ${currency.format(roundCents(actualTotal - entry.total))}`}
                        {actualHours.trim() &&
                          ` · ${flow.actualHoursTotal}: ${actualHours}h`}
                      </small>
                    )}
                  </span>
                  <div className="quote-archive-actions">
                    <button
                      type="button"
                      className="tool-secondary"
                      onClick={() => restoreProposal(index)}
                    >
                      {bf.reopenPrefix}{' '}
                      {entry.fields.project || bf.unnamedProject}
                    </button>
                    <button
                      type="button"
                      className="tool-secondary"
                      aria-label={formatMessage(bf.removeArchivedAria, {
                        name: entry.fields.project || bf.unnamedProposal,
                      })}
                      onClick={() => setConfirmRemoveArchive(index)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
          <a
            className="tool-text-action budget-complement-btn"
            href="/meu-atelie?secao=backup"
            onClick={(event) => {
              event.preventDefault();
              navigateStudio('/meu-atelie?secao=backup');
            }}
          >
            {t.shortcuts.backup.title}
          </a>
        </BudgetDialog>
      )}
      {active && editor && (
        <MaterialEditor
          initial={editor.initial}
          levels={levels}
          presets={presets}
          onUsePreset={(preset) => {
            save((current) => ({
              ...current,
              materials: [
                ...current.materials,
                {
                  ...preset,
                  id: newMaterialId(),
                  used: '',
                  active: true,
                  sourceKey: undefined,
                },
              ],
            }));
            closeEditor();
          }}
          onRemovePreset={(preset) =>
            save((current) => ({
              ...current,
              presets: current.presets?.filter((item) => item.id !== preset.id),
            }))
          }
          onSavePreset={savePreset}
          onClose={closeEditor}
          onSave={commitMaterial}
          onRemove={() => {
            const id = editor.initial?.id;
            save((current) => ({
              ...current,
              materials: current.materials.filter((item) => item.id !== id),
            }));
            closeEditor();
          }}
        />
      )}
      <ConfirmDialog
        open={confirmArchive}
        title={bf.archiveConfirmTitle}
        description={bf.archiveConfirmDesc}
        confirmLabel={bf.archiveConfirmBtn}
        onCancel={() => setConfirmArchive(false)}
        onConfirm={archiveAndStartNew}
      />
      <ConfirmDialog
        open={confirmRemoveArchive !== null}
        title={bf.archiveSummary.replace(/\s*\(\{count\}\)/, '')}
        description={
          confirmRemoveArchive !== null
            ? (archive[confirmRemoveArchive]?.fields.project ??
              bf.unnamedProposal)
            : ''
        }
        confirmLabel={t.common.remove}
        onCancel={() => setConfirmRemoveArchive(null)}
        onConfirm={() => {
          if (confirmRemoveArchive !== null)
            removeArchivedProposal(confirmRemoveArchive);
          setConfirmRemoveArchive(null);
        }}
      />
      <ConfirmDialog
        open={confirmClear}
        title={bf.clearConfirmTitle}
        description={bf.clearConfirmDesc}
        confirmLabel={bf.clearBudget}
        onCancel={() => setConfirmClear(false)}
        onConfirm={clearCurrentBudget}
      />
    </div>
  );
}
