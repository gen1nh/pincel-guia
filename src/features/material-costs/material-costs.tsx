import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  AlertCircle,
  Archive,
  CheckCircle2,
  Image as ImageIcon,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Download,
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
  type MaterialEntry,
} from '../../infrastructure/material-cost-draft-store';
import { ConfirmDialog, StudioDialog } from '../../ui/studio-dialog';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { StudioHeading } from '../../ui/studio-heading';
import { EmptyGuideSteps } from '../../ui/empty-guide-steps';
import {
  currencyFormatterFor,
  formatMessage,
  quantityFormatterFor,
  type UiDictionary,
} from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { useStudioNotice } from '../../ui/studio-notice';
import { prefersReducedMotion, useAnimatedNumber } from '../../ui/studio-motion';
import { requestStudioPersistence } from '../../infrastructure/storage-persist';
import {
  budgetExpenseKeys,
  computeBudgetQuote,
  parseBudgetNumber,
  roundCents,
} from '../../domain/budget/quote';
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

function changeUnit(
  item: MaterialValues,
  unit: MaterialEntry['unit'],
  quantityFormat: Intl.NumberFormat,
) {
  if (unit === item.unit) return item;
  const [from, fromScale] = units[item.unit];
  const [to, toScale] = units[unit];
  function convert(value: string) {
    const amount = parseBudgetNumber(value) * (fromScale / toScale);
    return from === to && Number.isFinite(amount)
      ? quantityFormat.format(amount)
      : '';
  }
  return {
    ...item,
    unit,
    packageSize: convert(item.packageSize),
    used: convert(item.used),
  };
}

function describeMaterialStatus(
  item: MaterialEntry,
  cost: number | undefined,
  copy: UiDictionary['budgetFull'],
  currency: Intl.NumberFormat,
  quantityFormat: Intl.NumberFormat,
) {
  const price = parseBudgetNumber(item.price);
  const pkg = parseBudgetNumber(item.packageSize);
  const used = parseBudgetNumber(item.used);
  if (cost !== undefined) {
    return {
      complete: true,
      detail: formatMessage(copy.statusDetail, {
        used: quantityFormat.format(used),
        package: quantityFormat.format(pkg),
        unit: item.unit,
        price: currency.format(price),
      }),
      priceText: currency.format(cost),
    };
  }
  const missing: string[] = [];
  if (!Number.isFinite(price) || price < 0) missing.push(copy.missingPrice);
  if (!Number.isFinite(pkg) || pkg <= 0) missing.push(copy.missingPackage);
  if (!Number.isFinite(used) || used < 0) missing.push(copy.missingUsed);
  return {
    complete: false,
    detail: missing.length
      ? formatMessage(copy.statusMissing, { items: missing.join(', ') })
      : copy.statusPendingValues,
    priceText: copy.statusPending,
  };
}

function quoteEntryFromDraft(
  draft: MaterialCostDraft,
): ArchivedProposal | undefined {
  const quote = computeBudgetQuote(draft).resolved;
  if (!quote || quote.total <= 0) return undefined;
  const fields = Object.fromEntries(
    proposalTextKeys.map((key) => [key, draft.proposal[key]]),
  ) as ArchivedProposal['fields'];
  return {
    pieces: quote.pieces,
    total: quote.total,
    savedAt: new Date().toISOString(),
    batch: draft.batch,
    materials: draft.materials.map((item) => ({ ...item })),
    proposal: { ...draft.proposal },
    fields,
  };
}

const fields = [
  { key: 'price', labelKey: 'editorPrice' },
  { key: 'packageSize', labelKey: 'editorPackageSize' },
  { key: 'used', labelKey: 'editorUsed' },
] as const;

function MaterialEditor({
  initial,
  onClose,
  onSave,
  onRemove,
}: {
  initial: MaterialEntry | null;
  onClose: () => void;
  onSave: (value: MaterialValues) => void;
  onRemove: () => void;
}) {
  const { t, prefs } = useStudioPreferences();
  const bf = t.budgetFull;
  const quantityFormat = useMemo(
    () => quantityFormatterFor(prefs.language),
    [prefs.language],
  );
  const [item, setItem] = useState<MaterialValues | null>(initial);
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
    setItem({ ...choice, price: '', used: '', includeInQuote: true });
  }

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
        </div>
      )}
      {item ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (item.name.trim()) onSave({ ...item, name: item.name.trim() });
          }}
        >
          <div className="material-cost-fields">
            <label className="material-cost-name">
              {bf.editorMaterial}
              <input
                required
                data-field="name"
                value={item.name}
                onChange={(event) =>
                  setItem({ ...item, name: event.target.value })
                }
              />
            </label>
            <label>
              {bf.editorUnit}
              <select
                value={item.unit}
                onChange={(event) =>
                  setItem(
                    changeUnit(
                      item,
                      event.target.value as MaterialEntry['unit'],
                      quantityFormat,
                    ),
                  )
                }
              >
                {materialUnits.map((unit) => (
                  <option key={unit}>{unit}</option>
                ))}
              </select>
            </label>
            {fields.map(({ key, labelKey }) => (
              <label key={key}>
                {bf[labelKey]}
                {key === 'price' ? '' : ' (' + item.unit + ')'}
                <input
                  data-field={key}
                  inputMode="decimal"
                  value={item[key]}
                  onChange={(event) =>
                    setItem({
                      ...item,
                      [key]: event.target.value,
                      // Typing a real price/package replaces the
                      // reference estimate the wishlist inserted.
                      ...(key === 'price' || key === 'packageSize'
                        ? { priceEstimate: undefined }
                        : {}),
                    })
                  }
                />
              </label>
            ))}
          </div>
          {item.priceEstimate && (
            <p className="budget-status-hint" role="note">
              {bf.priceEstimateHint}
            </p>
          )}
          <div className="studio-dialog-actions">
            {initial ? (
              <button
                type="button"
                className="tool-secondary"
                onClick={onRemove}
              >
                <Trash2 size={16} aria-hidden="true" /> {bf.editorRemove}
              </button>
            ) : (
              <button
                type="button"
                className="tool-secondary"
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
  const currency = useMemo(
    () => currencyFormatterFor(prefs.language),
    [prefs.language],
  );
  const quantityFormat = useMemo(
    () => quantityFormatterFor(prefs.language),
    [prefs.language],
  );
  const [draft, setDraft] = useState(
    () => readMaterialCostDraft() ?? emptyMaterialCostDraft,
  );
  const { materials, batch, proposal, presets = [], archive = [] } = draft;
  const [presetId, setPresetId] = useState('');
  const selectedPreset = presets.find(({ id }) => String(id) === presetId);
  const pending = useRef<
    Array<(current: MaterialCostDraft) => MaterialCostDraft>
  >([]);
  const writes = useRef(Promise.resolve());
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState('');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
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
  const [updatedInAnotherTab, setUpdatedInAnotherTab] = useState(false);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (
        event.storageArea === localStorage &&
        (event.key === materialCostDraftKey || event.key === null)
      ) {
        if (!pending.current.length)
          setDraft(readMaterialCostDraft() ?? emptyMaterialCostDraft);
        setUpdatedInAnotherTab(true);
      }
    }
    function syncLocal() {
      if (!pending.current.length)
        setDraft(readMaterialCostDraft() ?? emptyMaterialCostDraft);
    }
    window.addEventListener('storage', sync);
    window.addEventListener(budgetSyncEventName, syncLocal);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(budgetSyncEventName, syncLocal);
    };
  }, []);

  function save(change: (current: MaterialCostDraft) => MaterialCostDraft) {
    pending.current.push(change);
    setDraft(change);
    writes.current = writes.current.then(async () => {
      const changes = pending.current.slice();
      if (!changes.length) return;
      try {
        await updateMaterialCostDraft((current) =>
          changes.reduce((next, apply) => apply(next), current),
        );
        pending.current.splice(0, changes.length);
        if (!pending.current.length)
          setDraft(readMaterialCostDraft() ?? emptyMaterialCostDraft);
        setStorageError(false);
      } catch {
        setStorageError(true);
      }
    });
  }
  // Single pricing source: domain/budget/quote.ts computes the screen
  // numbers and the resolved proposal price from the same draft, so the
  // Resumo and the Prévia can never disagree (live price when the costs
  // close, saved `prepared` fallback only without current costs).
  const quote = computeBudgetQuote(draft);
  const {
    pieces,
    validPieces,
    complete,
    materialsTotal: total,
    laborAndExtras,
    productionCost,
    sale: roundedSale,
    feeAndMarginAmount,
    excessiveMarginOrFee,
    valid: validQuote,
  } = quote;
  const { packaging, shipping, overhead, fee, margin } = quote.expenses;
  const priced = materials.map((item, index) => ({
    item,
    cost: quote.materialCosts[index],
  }));
  const ready =
    quote.includedCount > 0 &&
    complete &&
    Number.isFinite(total) &&
    validPieces;
  const activeExtrasCount = [packaging, shipping, overhead, fee, margin].filter(
    (value) => value > 0,
  ).length;
  const shareDenominator = validQuote && roundedSale > 0 ? roundedSale : 1;
  const materialsShare = validQuote
    ? Math.min(100, Math.round((total / shareDenominator) * 100))
    : 0;
  const laborShare = validQuote
    ? Math.min(
        100 - materialsShare,
        Math.round((laborAndExtras / shareDenominator) * 100),
      )
    : 0;
  const marginShare = validQuote
    ? Math.max(0, 100 - materialsShare - laborShare)
    : 0;
  const liveQuote = quote.resolved;
  const proposalPieces = liveQuote?.pieces;
  const proposalTotal = liveQuote?.total;
  // A prévia mostra uma proposta salva (não o preço do lote atual) quando
  // não há custos atuais e só resta o fallback do `prepared`.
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
  const exportable =
    proposalTotal !== undefined &&
    proposalTotal > 0 &&
    Boolean(proposal.project.trim());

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
    defaultSubtitle: bf.defaultSubtitle,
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
  };

  function savePreset(item: MaterialEntry) {
    const id = newMaterialId();
    save((current) => {
      const presets = current.presets ?? [];
      const existing = presets.find(
        (preset) => preset.name === item.name && preset.unit === item.unit,
      );
      const next = { ...item, id: existing?.id ?? id };
      return {
        ...current,
        presets: [...presets.filter(({ id }) => id !== next.id), next],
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
      // Preserva a proposta reaberta no histórico e arquiva o rascunho atual
      // caso tenha valor diferente antes de restaurar insumos e custos completos.
      const entry = quoteEntryFromDraft(current);
      const existingArchive = current.archive ?? [];
      // Só é "já arquivado" se for o mesmo trabalho inteiro (insumos e
      // custos de produção incluídos); mesmo total/textos com insumos
      // diferentes arquiva, nunca descarta o rascunho.
      const alreadyArchived =
        entry &&
        existingArchive.some((item) => isSameArchivedProposal(entry, item));
      const restoredMaterials = (previous.materials ?? []).map((item) => ({
        ...item,
      }));
      const restoredProposal: ProposalFields = {
        ...emptyMaterialCostDraft.proposal,
        contact: current.proposal.contact,
        quoteTheme: current.proposal.quoteTheme,
        quoteAccent: current.proposal.quoteAccent,
        quoteLogo: current.proposal.quoteLogo,
        ...(previous.proposal ?? {}),
        ...previous.fields,
      };
      const hasRestoredBreakdown =
        restoredMaterials.length > 0 ||
        budgetExpenseKeys.some((key) => restoredProposal[key].trim() !== '');
      return {
        ...current,
        materials: restoredMaterials,
        batch: previous.batch ?? String(previous.pieces),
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
    requestAnimationFrame(() => proposalHeading.current?.focus());
  }

  function removeArchivedProposal(index: number) {
    save((current) => ({
      ...current,
      archive: current.archive?.filter((_, item) => item !== index) ?? [],
    }));
    notify(bf.removedNotice);
  }

  // Arquiva a proposta atual e limpa os custos para começar um novo
  // trabalho. Nada é limpo sem a confirmação do diálogo.
  function archiveAndStartNew() {
    if (!liveQuote || liveQuote.total <= 0) return;
    setConfirmArchive(false);
    setReopenedIssuedAt(undefined);
    save((current) => {
      const entry = quoteEntryFromDraft(current);
      if (!entry) return current;
      return {
        ...emptyMaterialCostDraft,
        presets: current.presets,
        archive: [entry, ...(current.archive ?? [])],
        proposal: {
          ...emptyMaterialCostDraft.proposal,
          seller: current.proposal.seller,
          contact: current.proposal.contact,
          quoteTheme: current.proposal.quoteTheme,
          quoteAccent: current.proposal.quoteAccent,
          quoteLogo: current.proposal.quoteLogo,
        },
      };
    });
    playStudioSound('complete');
    void requestStudioPersistence();
    requestAnimationFrame(() => proposalHeading.current?.focus());
  }

  function clearCurrentBudget() {
    setConfirmClear(false);
    setReopenedIssuedAt(undefined);
    save((current) => ({
      ...emptyMaterialCostDraft,
      presets: current.presets,
      archive: current.archive,
      proposal: {
        ...emptyMaterialCostDraft.proposal,
        seller: current.proposal.seller,
        contact: current.proposal.contact,
        quoteTheme: current.proposal.quoteTheme,
        quoteAccent: current.proposal.quoteAccent,
        quoteLogo: current.proposal.quoteLogo,
      },
    }));
    notify(bf.clearedNotice);
    requestAnimationFrame(() => addTrigger.current?.focus());
  }

  const hasClearableBudget =
    materials.length > 0 ||
    Boolean(savedQuote) ||
    Boolean(proposal.project.trim()) ||
    Boolean(proposal.client.trim()) ||
    Number(batch) !== 1 ||
    Object.values(quote.expenses).some((value) => value > 0);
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
        'priceEstimate',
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

  return (
    <div className="tool-page quote-page">
      <StudioHeading
        title={t.pages.budget.title}
        description={t.pages.budget.description}
        guide={t.guides.budget}
      >
        <button
          type="button"
          className="tool-secondary quote-preview-shortcut"
          onClick={() => quotePreviewHeading.current?.focus()}
        >
          {t.budget.previewShortcut}
        </button>
      </StudioHeading>
      {!materials.length && !validQuote && !savedQuote && (
        <section className="tool-surface budget-first-guide">
          <EmptyGuideSteps guide={t.guides.budget} />
        </section>
      )}
      {storageError && (
        <p role="status">
          O navegador não conseguiu salvar o rascunho. Os dados continuam nesta
          aba.
        </p>
      )}
      {updatedInAnotherTab && !storageError && (
        <p role="status">
          Rascunho editado em outra aba. Para cada campo, vale a última edição
          salva.
        </p>
      )}
      <div className="material-cost-workbench">
        <div className="budget-workspace">
          <section
            className="tool-surface material-cost-list"
            aria-labelledby="material-cost-items"
          >
            <div className="budget-list-header">
              <div className="budget-section-title">
                <h2 id="material-cost-items">{t.budget.itemsTitle}</h2>
                {materials.length > 0 && (
                  <span className="studio-tag-pill is-neutral">
                    {`${materials.length} ${materials.length === 1 ? t.common.itemSingular : t.common.itemsPlural}`}
                  </span>
                )}
              </div>
              <div className="budget-list-actions">
                {hasClearableBudget && (
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={() => setConfirmClear(true)}
                  >
                    <RotateCcw size={15} aria-hidden="true" /> {bf.clearBudget}
                  </button>
                )}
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
                  <Plus size={16} aria-hidden="true" /> {t.budget.addSupply}
                </button>
              </div>
            </div>
            <p className="budget-status-hint">{bf.batchHint}</p>
            <MeshEstimator
              incomingMesh={incomingMesh}
              onOpenIn3d={onOpenIn3d}
              onApply={(estimate, meshName) => {
                if (!Number.isFinite(estimate.amount) || estimate.amount <= 0) {
                  return;
                }
                setReopenedIssuedAt(undefined);
                save((current) => ({
                  ...current,
                  materials: [
                    ...current.materials,
                    {
                      id: newMaterialId(),
                      name: meshName
                        ? `${estimate.defaultName} (${meshName})`
                        : estimate.defaultName,
                      unit: estimate.unit,
                      price: estimate.estimatedPrice,
                      packageSize: estimate.packageSize,
                      used: quantityFormat.format(estimate.amount),
                      includeInQuote: true,
                    },
                  ],
                  proposal: current.proposal.project.trim()
                    ? current.proposal
                    : { ...current.proposal, project: meshName },
                }));
                notify(t.meshEstimator.appliedNotice);
              }}
            />
            {presets.length > 0 && (
              <div className="budget-presets">
                <label>
                  Insumos salvos
                  <select
                    value={selectedPreset ? presetId : ''}
                    onChange={(event) => setPresetId(event.target.value)}
                  >
                    <option value="">{bf.chooseSupply}</option>
                    {presets.map(({ id, name, unit }) => (
                      <option value={id} key={id}>
                        {name} · {unit}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!selectedPreset}
                  onClick={() => {
                    if (!selectedPreset) return;
                    const item = { ...selectedPreset, id: newMaterialId() };
                    save((current) => ({
                      ...current,
                      materials: [...current.materials, item],
                    }));
                  }}
                >
                  Usar neste trabalho
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!selectedPreset}
                  onClick={() => {
                    const id = selectedPreset?.id;
                    save((current) => ({
                      ...current,
                      presets: current.presets?.filter(
                        (preset) => preset.id !== id,
                      ),
                    }));
                    setPresetId('');
                  }}
                >
                  Remover preset
                </button>
              </div>
            )}
            {!materials.length && (
              <p className="budget-empty-banner">
                Nenhum material adicionado ainda.
              </p>
            )}
            {priced.length > 0 && (
              <div className="budget-items-stack">
                {priced.map(({ item, cost }, index) => {
                  const name = item.name.trim() || `Insumo ${index + 1}`;
                  const status = describeMaterialStatus(
                    item,
                    cost,
                    bf,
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
                        <span
                          className={
                            status.complete
                              ? 'budget-row-icon is-ready'
                              : 'budget-row-icon is-pending'
                          }
                          aria-hidden="true"
                        >
                          {status.complete ? (
                            <CheckCircle2 size={15} />
                          ) : (
                            <AlertCircle size={15} />
                          )}
                        </span>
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
                            {item.priceEstimate && (
                              <span
                                className="studio-tag-pill is-neutral"
                                title={bf.priceEstimateHint}
                              >
                                {' '}
                                {bf.priceEstimateBadge}
                              </span>
                            )}
                            {cost !== undefined && validPieces && (
                              <span>
                                {' '}
                                · {currency.format(cost / pieces)}/
                                {bf.pieceSingular}
                              </span>
                            )}
                          </small>
                        </div>
                        <div className="budget-row-actions">
                          <span
                            className={
                              status.complete
                                ? 'budget-item-cost'
                                : 'budget-item-cost is-pending'
                            }
                          >
                            {status.priceText}
                          </span>
                          <div className="budget-row-btns">
                            <button
                              type="button"
                              className="budget-edit-btn"
                              disabled={!item.name.trim()}
                              aria-label={`Salvar ${name} como preset`}
                              onClick={() => savePreset(item)}
                            >
                              Salvar preset
                            </button>
                            <button
                              type="button"
                              className="budget-edit-btn"
                              aria-haspopup="dialog"
                              aria-label={`Editar ${name}`}
                              onClick={(event) => {
                                editorTrigger.current = event.currentTarget;
                                setEditor({ initial: item });
                              }}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              <span>
                                {status.complete
                                  ? bf.editSupply
                                  : bf.completeSupply}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </motion.fieldset>
                  );
                })}
              </div>
            )}
          </section>

          <section
            className="tool-surface material-cost-config"
            aria-labelledby="budget-production-title"
          >
            <h2 id="budget-production-title">{bf.productionTitle}</h2>
            <p className="budget-status-hint">{bf.currencyHint}</p>
            <div className="budget-primary-fields">
              <label>
                {bf.pieceCount}
                <span className="budget-unit-input">
                  <input
                    inputMode="numeric"
                    value={batch}
                    onChange={(event) => {
                      const batch = event.target.value;
                      save((current) => ({ ...current, batch }));
                    }}
                    aria-invalid={!validPieces}
                  />
                  <span aria-hidden="true">{bf.unitPieceShort}</span>
                </span>
              </label>
              <label>
                {bf.hoursSpent}
                <span className="budget-unit-input">
                  <input
                    inputMode="decimal"
                    value={proposal.laborHours}
                    onChange={(event) =>
                      setProposalField('laborHours', event.target.value)
                    }
                  />
                  <span aria-hidden="true">h</span>
                </span>
              </label>
              <label>
                {bf.hourLabel}
                <span className="budget-unit-input">
                  <span className="budget-unit-prefix" aria-hidden="true">
                    R$
                  </span>
                  <input
                    inputMode="decimal"
                    value={proposal.hourlyRate}
                    onChange={(event) =>
                      setProposalField('hourlyRate', event.target.value)
                    }
                  />
                </span>
              </label>
            </div>
            {!validPieces && (
              <p className="budget-status-hint is-pending">
                {bf.invalidPiecesHint}
              </p>
            )}
            <details className="studio-disclosure budget-extras-disclosure">
              <summary>
                <span>{bf.extrasDisclosureTitle}</span>
                {activeExtrasCount > 0 && (
                  <span className="budget-summary-badge">
                    {activeExtrasCount}{' '}
                    {activeExtrasCount === 1
                      ? bf.activeSingular
                      : bf.activePlural}
                  </span>
                )}
              </summary>
              <div className="quote-expenses budget-extras-grid">
                {(
                  [
                    ['packaging', bf.packagingLabel, 'R$', 'prefix'],
                    ['shipping', bf.shippingLabel, 'R$', 'prefix'],
                    ['overhead', bf.extraCostLabel, 'R$', 'prefix'],
                    ['fee', bf.feePctLabel, '%', 'suffix'],
                    ['margin', bf.marginPctLabel, '%', 'suffix'],
                  ] as const
                ).map(([key, label, unit, placement]) => (
                  <label key={key}>
                    {label}
                    <span className="budget-unit-input">
                      {placement === 'prefix' && (
                        <span className="budget-unit-prefix" aria-hidden="true">
                          {unit}
                        </span>
                      )}
                      <input
                        inputMode="decimal"
                        value={proposal[key]}
                        onChange={(event) =>
                          setProposalField(key, event.target.value)
                        }
                      />
                      {placement === 'suffix' && (
                        <span aria-hidden="true">{unit}</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
              <p
                className={
                  excessiveMarginOrFee
                    ? 'budget-status-hint is-pending'
                    : 'budget-status-hint'
                }
                role={excessiveMarginOrFee ? 'alert' : undefined}
              >
                {excessiveMarginOrFee
                  ? bf.excessiveFeeMarginError
                  : bf.feeMarginRuleHint}
              </p>
            </details>
          </section>

          <section
            className="tool-surface quote-editor"
            aria-labelledby="quote-editor-title"
          >
            <h2 id="quote-editor-title" ref={proposalHeading} tabIndex={-1}>
              {bf.clientCardTitle}
            </h2>
            {savedQuote && (
              <p className="budget-status-hint">{bf.savedPreviewHint}</p>
            )}
            <div className="quote-expenses">
              {(
                [
                  ['seller', bf.sellerField],
                  ['contact', bf.contactField],
                  ['client', bf.clientField],
                  ['validity', bf.validityField],
                  ['project', bf.projectField],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className={key === 'project' ? 'quote-field-wide' : undefined}
                >
                  {label}
                  <input
                    type={key === 'validity' ? 'date' : 'text'}
                    placeholder={
                      key === 'contact' ? bf.contactOptionalHint : undefined
                    }
                    value={proposal[key]}
                    onChange={(event) =>
                      setProposalField(key, event.target.value)
                    }
                  />
                </label>
              ))}
            </div>
            <div className="quote-logo-field">
              <div className="quote-logo-preview">
                {proposal.quoteLogo ? (
                  <img src={proposal.quoteLogo} alt={bf.logoAlt} />
                ) : (
                  <span aria-hidden="true">
                    {studioInitials(proposal.seller.trim() || 'OR')}
                  </span>
                )}
              </div>
              <div className="quote-logo-actions">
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
                    className="tool-secondary"
                    onClick={() => setProposalField('quoteLogo', '')}
                  >
                    {bf.removeLogo}
                  </button>
                )}
              </div>
            </div>
            <label>
              {bf.termsLabel}
              <textarea
                value={proposal.terms}
                onChange={(event) =>
                  setProposalField('terms', event.target.value)
                }
              />
            </label>
            {archive.length > 0 && (
              <details className="studio-disclosure">
                <summary>
                  {formatMessage(bf.archiveSummary, { count: archive.length })}
                </summary>
                <ul className="quote-archive-list">
                  {archive.map(({ fields, total }, index) => (
                    <li key={index}>
                      <span>
                        {fields.project || bf.unnamedProject} ·{' '}
                        {currency.format(roundCents(total))}
                      </span>
                      <div className="quote-archive-actions">
                        <button
                          type="button"
                          className="tool-secondary"
                          onClick={() => restoreProposal(index)}
                        >
                          {bf.reopenPrefix}{' '}
                          {fields.project || bf.unnamedProject}
                        </button>
                        <button
                          type="button"
                          className="tool-secondary"
                          aria-label={`Remover ${fields.project || 'proposta sem nome'} do histórico`}
                          onClick={() => removeArchivedProposal(index)}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>
        </div>

        <aside className="budget-output-rail">
          <section
            className="tool-surface material-cost-total"
            aria-labelledby="material-cost-total"
          >
            <div className="studio-card-head">
              <h2 id="material-cost-total">{bf.summaryTitle}</h2>
              {validQuote && feeAndMarginAmount > 0 && (
                <span className="studio-tag-pill">
                  +{currency.format(feeAndMarginAmount)} {bf.feesMarginSuffix}
                </span>
              )}
            </div>
            <dl
              aria-live="polite"
              className="quote-price-summary"
              data-ready={validQuote || savedQuote ? 'true' : 'false'}
              hidden={!materials.length && !validQuote && !savedQuote}
            >
              <div>
                <dt>{savedQuote ? bf.savedPriceLabel : bf.finalPriceLabel}</dt>
                <dd>{displayedTotal}</dd>
              </div>
              {(savedQuote
                ? savedQuote.pieces > 1
                : validPieces && pieces > 1) && (
                <div>
                  <dt>{bf.finalPerPieceLabel}</dt>
                  <dd>{displayedUnit}</dd>
                </div>
              )}
            </dl>
            {validQuote && (
              <div className="budget-composition" aria-hidden="true">
                <div className="budget-composition-bar">
                  {materialsShare > 0 && (
                    <span
                      className="seg-materials"
                      style={{ width: `${materialsShare}%` }}
                    />
                  )}
                  {laborShare > 0 && (
                    <span
                      className="seg-labor"
                      style={{ width: `${laborShare}%` }}
                    />
                  )}
                  {marginShare > 0 && (
                    <span
                      className="seg-margin"
                      style={{ width: `${marginShare}%` }}
                    />
                  )}
                </div>
                <div className="budget-composition-legend">
                  <span>
                    <i className="dot-materials" /> {bf.compMaterials}{' '}
                    {materialsShare}%
                  </span>
                  <span>
                    <i className="dot-labor" /> {bf.compLabor} {laborShare}%
                  </span>
                  <span>
                    <i className="dot-margin" /> {bf.compFeesMargin}{' '}
                    {marginShare}%
                  </span>
                </div>
              </div>
            )}
            {savedQuote ? (
              <p className="budget-status-hint">
                Proposta salva — sem custos neste lote. Edite os custos para
                calcular um novo preço.
              </p>
            ) : (
              !materials.length &&
              !validQuote && (
                <p className="budget-status-hint">
                  Adicione um insumo ou informe horas de trabalho em produção
                  para calcular o preço.
                </p>
              )
            )}
            {materials.length > 0 && !complete && (
              <p className="budget-status-hint is-pending">
                Complete os itens pendentes em insumos para fechar o preço deste
                trabalho.
              </p>
            )}
            {excessiveMarginOrFee && (
              <p className="budget-status-hint is-pending" role="alert">
                Taxas e margem somam 100% ou mais. Ajuste esses percentuais em
                Produção para calcular o valor final.
              </p>
            )}
            <div
              className="budget-breakdown"
              hidden={!materials.length && !validQuote}
            >
              <dl id="quote-material-totals">
                <div>
                  <dt>{bf.materialsSubtotal}</dt>
                  <dd>{ready ? currency.format(total) : '—'}</dd>
                </div>
                <div>
                  <dt>{bf.materialsPerPieceLabel}</dt>
                  <dd>{ready ? currency.format(total / pieces) : '—'}</dd>
                </div>
              </dl>
              <dl>
                <div>
                  <dt>{bf.totalCost}</dt>
                  <dd>{validQuote ? currency.format(productionCost) : '—'}</dd>
                </div>
              </dl>
            </div>
            {validQuote && roundedSale <= 0 && (
              <p className="budget-status-hint">{bf.minTotalHint}</p>
            )}
          </section>

          <section
            className="tool-surface quote-proposal"
            aria-label={bf.previewExportAria}
          >
            <div className="quote-preview-head">
              <h2
                id="quote-preview-heading"
                ref={quotePreviewHeading}
                tabIndex={-1}
              >
                {bf.previewTitle}
              </h2>
              <div className="quote-template-controls">
                <div
                  className="quote-theme-pills"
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
                      aria-label={`Cor ${item.label}`}
                      aria-pressed={
                        (proposal.quoteAccent || '#ff6b4a') === item.hex
                      }
                      style={{ background: item.hex }}
                      onClick={() => setProposalField('quoteAccent', item.hex)}
                    />
                  ))}
                </div>
              </div>
            </div>
            <article
              ref={quoteDocRef}
              className="quote-document"
              data-theme={(proposal.quoteTheme || 'editorial') as QuoteThemeId}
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
                    <span>{proposal.contact.trim() || bf.defaultSubtitle}</span>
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
                      {proposalPieces !== undefined && (
                        <small>
                          {bf.customOrderPrefix} · {proposalPieces}{' '}
                          {proposalPieces === 1
                            ? bf.pieceSingular
                            : bf.piecesPlural}
                        </small>
                      )}
                    </td>
                    <td>{proposalPieces ?? '—'}</td>
                  </tr>
                </tbody>
              </table>
              <div className="quote-doc-total-box">
                <div>
                  <small>{bf.totalInvestmentLabel}</small>
                  <strong>
                    {proposalTotal === undefined
                      ? '—'
                      : currency.format(proposalTotal)}
                  </strong>
                  {unitBreakdown?.summaryLine && (
                    <span>{unitBreakdown.summaryLine}</span>
                  )}
                </div>
              </div>
              {proposal.terms && (
                <div className="quote-doc-terms">
                  <h4>{bf.termsTitle}</h4>
                  <p>{proposal.terms}</p>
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
            <div className="quote-actions-footer">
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
              {!exportable && (
                <p className="budget-status-hint is-pending">
                  {bf.fillProjectHint}
                </p>
              )}
              <div className="quote-export-row">
                <button
                  type="button"
                  className="tool-primary"
                  disabled={!exportable}
                  onClick={() => window.print()}
                >
                  <Printer size={16} aria-hidden="true" /> {bf.printPdf}
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!exportable || downloading}
                  onClick={() => void exportPdf()}
                >
                  <Download size={16} aria-hidden="true" />{' '}
                  {downloading ? bf.savingAction : bf.downloadPdf}
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={!exportable || downloading}
                  onClick={() => void exportImage()}
                >
                  <ImageIcon size={16} aria-hidden="true" /> {bf.exportWhatsapp}
                </button>
                {downloadError && <p role="alert">{downloadError}</p>}
              </div>
              <button
                type="button"
                className="tool-secondary quote-archive-btn"
                disabled={proposalTotal === undefined || proposalTotal <= 0}
                onClick={() => setConfirmArchive(true)}
              >
                <Archive size={16} aria-hidden="true" /> {bf.saveProposal}
              </button>
              <small className="budget-status-hint">
                {bf.archiveHelpHint}
              </small>
            </div>
          </section>
        </aside>
      </div>
      {active && editor && (
        <MaterialEditor
          initial={editor.initial}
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
