import {
  writeMixDraft,
  type MixDraft,
  type MixOrigin,
} from '../../infrastructure/mix-draft-store';
import { formatMessage } from '../../domain/i18n';
import { useStudioNotice } from '../../ui/studio-notice';
import { defaultPrimer, type PrimerSetup } from '../../domain/color/primer';
import { DilutionControls } from './dilution-controls';
import type { Preparation } from '../../domain/color/dilution';
import { DropStepper } from './drop-stepper';
import {
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Info,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import {
  decodeMixShareParam,
  encodeMixShareParam,
  mixFormulasEqual,
} from '../../domain/color/share-link';
import { ConfirmDialog, StudioDialog } from '../../ui/studio-dialog';
import { copyTextToClipboard } from '../../infrastructure/file-io';
import { addPaintsToBudgetDraft } from '../../infrastructure/material-cost-draft-store';
import { CatalogPicker } from '../../ui/catalog-picker';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { StudioHeading } from '../../ui/studio-heading';
import { rangeFillPercent } from '../../ui/range-fill';
import { moduleGuides } from '../../domain/module-guides';
import { animateInkRipple, useStaggerEntrance } from '../../ui/studio-motion';
import { calculateRecipe } from '../../domain/color/recipe';
import { colorDistance } from '../../domain/color/match';
import { AnimatedIcon } from '../../ui/animated-icon';
import { dryTestCorrectionIndex } from './dry-test-correction';
import '../../ui/tool-panels.css';
import './recipe.css';
import { mixPigments } from '../../domain/color/spectral-mix';
import { SaveRecipe } from './save-recipe';
import { NearestPaint } from './nearest-paint';
import { PrimerPreview } from './primer-preview';
import { PieceEstimate } from './piece-estimate';
import type { PieceSize } from '../../domain/color/paint-usage';
import {
  paintBrandLabel,
  type RecipePaint,
} from '../../domain/color/saved-recipe';
import {
  applyScaleSample,
  defaultMixPaints,
  defaultMixSnapshot,
  mixFormula,
  mixSnapshot,
  recipePaintPreservingIdentity,
  scaleFormulaPercentages,
  type MixPaint,
} from './mix-snapshot';

const dryTestFeedback = [
  'lighter',
  'darker',
  'vivid',
  'muted',
  'warmer',
  'cooler',
  'match',
] as const;
type Paint = MixPaint;
export function Mixer({
  initialPaints,
  initialThinner = 0,
  initialPreparation,
  initialPrimer,
  initialPiece,
  initialOrigin,
  primerRequest = 0,
  active = true,
  sharedLink = false,
  onDirtyChange,
  restoredDraft,
  onDraftChange,
  onCorrect,
  onFindSimilar,
  onOpenAtelier,
  onOpenBudget,
  onOpenCel,
  onFindTarget,
}: {
  initialPaints?: RecipePaint[];
  initialThinner?: number;
  initialPreparation?: Preparation;
  initialPrimer?: PrimerSetup;
  /** Piece size saved with a recipe reopened in the mixer. */
  initialPiece?: PieceSize;
  initialOrigin?: MixOrigin;
  primerRequest?: number;
  active?: boolean;
  /** initialPaints came from a ?m= share link, not an in-app handoff. */
  sharedLink?: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  restoredDraft?: MixDraft;
  onDraftChange?: (draft?: MixDraft) => void;
  onCorrect?: (hex: string, drops: number, paints: RecipePaint[]) => void;
  onFindSimilar?: (hex: string, context: string) => void;
  onOpenAtelier?: () => void;
  onOpenBudget?: () => void;
  /** Open Cel shading carrying the origin target color as context. */
  onOpenCel?: (hex: string, name?: string) => void;
  /** Reopen Find colors on the origin target (URL keeps ?cor=). */
  onFindTarget?: (hex: string, context?: string) => void;
} = {}) {
  const { prefs, t } = useStudioPreferences();
  const [origin, setOrigin] = useState<MixOrigin | undefined>(
    // With a saved draft present, a shared link is pending confirmation:
    // do not claim the draft on screen came from the link.
    () =>
      sharedLink && restoredDraft
        ? restoredDraft.origin
        : (restoredDraft?.origin ?? initialOrigin),
  );
  // Dismissing the banner only hides it: the origin still belongs to
  // the draft and to the recipe saved from this mix.
  const [originDismissed, setOriginDismissed] = useState(false);
  const [originDetailsOpen, setOriginDetailsOpen] = useState(false);
  const [openPaintDetails, setOpenPaintDetails] = useState<number>();
  const [confirmClear, setConfirmClear] = useState(false);
  const [dryTestOpen, setDryTestOpen] = useState(false);
  const [targetDraft, setTargetDraft] = useState('');
  const [shareDraft, setShareDraft] = useState('');
  const [shareError, setShareError] = useState('');
  const targetDialog = useRef<HTMLDialogElement>(null);
  const shareDialog = useRef<HTMLDialogElement>(null);
  // Feedback e HEX observado moram fora da origem: remover o alvo
  // não apaga o teste seco já registrado. Eles voltam para a
  // origem efetiva que vai ao rascunho e à receita salva.
  const [dryFeedback, setDryFeedback] = useState<
    (typeof dryTestFeedback)[number] | undefined
  >(
    () =>
      (sharedLink && restoredDraft
        ? restoredDraft.origin
        : (restoredDraft?.origin ?? initialOrigin)
      )?.testFeedback as (typeof dryTestFeedback)[number] | undefined,
  );
  const [observedHex, setObservedHex] = useState<string | undefined>(
    () =>
      (sharedLink && restoredDraft
        ? restoredDraft.origin
        : (restoredDraft?.origin ?? initialOrigin)
      )?.observedHex,
  );
  const [correctionUndo, setCorrectionUndo] = useState<{
    paints: Paint[];
    name: string;
  }>();
  const [paints, setPaints] = useState<Paint[]>(
    () =>
      (restoredDraft?.paints ?? initialPaints)?.map((p, i) => ({
        ...recipePaintPreservingIdentity(p),
        rowId: i + 1,
      })) ?? defaultMixPaints.map((paint) => ({ ...paint })),
  );

  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const ingredients = useRef<HTMLDivElement>(null);
  const focusPaint = useRef<number | undefined>(undefined);
  const nextId = useRef(
    (restoredDraft?.paints.length ?? initialPaints?.length ?? 2) + 1,
  );
  const [preparation, setPreparation] = useState<Preparation>(
    restoredDraft?.preparation ??
      initialPreparation ?? { application: initialThinner ? 'brush' : 'color' },
  );
  const [thinner, setThinner] = useState(
    restoredDraft?.thinner ?? initialThinner,
  );
  const [primer, setPrimer] = useState(restoredDraft?.primer ?? initialPrimer);
  const [piece, setPiece] = useState<PieceSize | undefined>(
    restoredDraft?.piece ?? initialPiece,
  );
  // A shared link must not silently overwrite a different local draft:
  // keep showing (and persisting) the draft until the user chooses.
  const [pendingSharedLink, setPendingSharedLink] = useState(() => {
    if (!sharedLink || !initialPaints || !restoredDraft) return false;
    const sharedPreparation =
      initialPreparation ??
      ({ application: initialThinner ? 'brush' : 'color' } as Preparation);
    return !mixFormulasEqual(
      {
        ...restoredDraft,
        preparation:
          restoredDraft.preparation ??
          ({
            application: restoredDraft.thinner ? 'brush' : 'color',
          } as Preparation),
      },
      {
        paints: initialPaints,
        thinner: initialThinner,
        preparation: sharedPreparation,
        primer: initialPrimer,
        hex: '',
      },
    );
  });
  function stripSharedParam() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('m');
      window.history.replaceState(window.history.state, '', url);
    } catch {
      // Keeping the param only means the question repeats on reload.
    }
  }
  function acceptSharedLink() {
    if (!initialPaints) return;
    nextId.current = initialPaints.length + 1;
    // hasSeededDraft is already true: pending only happens with a draft.
    setPaints(
      initialPaints.map((paint, index) => ({
        ...recipePaintPreservingIdentity(paint),
        rowId: index + 1,
      })),
    );
    setThinner(initialThinner);
    setPreparation(
      initialPreparation ??
        ({ application: initialThinner ? 'brush' : 'color' } as Preparation),
    );
    setPrimer(initialPrimer);
    setPiece(undefined);
    setOrigin(initialOrigin);
    setDryFeedback(initialOrigin?.testFeedback as typeof dryFeedback);
    setObservedHex(initialOrigin?.observedHex);
    setCorrectionUndo(undefined);
    setOriginDismissed(false);
    setScaleStartId(undefined);
    setScaleEndId(undefined);
    setSelectedStep(null);
    setPendingSharedLink(false);
    stripSharedParam();
  }
  function declineSharedLink() {
    setPendingSharedLink(false);
    stripSharedParam();
  }
  const formula = useMemo(
    () => mixFormula(paints, preparation, thinner),
    [paints, preparation, thinner],
  );
  const previousFormula = useRef(formula);
  useLayoutEffect(() => {
    if (previousFormula.current !== formula) {
      previousFormula.current = formula;
      setPrimer((current) =>
        current?.tested ? { ...current, tested: false } : current,
      );
    }
  }, [formula]);
  const snapshot = mixSnapshot(paints, preparation, thinner, primer, piece);
  const baseline = useRef(restoredDraft ? null : snapshot);
  useLayoutEffect(() => {
    onDirtyChange?.(baseline.current !== snapshot);
  }, [snapshot, onDirtyChange]);
  useLayoutEffect(() => {
    if (focusPaint.current === undefined) return;
    const target = ingredients.current?.querySelector<HTMLButtonElement>(
      '[data-paint-id="' + focusPaint.current + '"] .catalog-selected',
    );
    (target ?? addButton.current)?.focus();
    focusPaint.current = undefined;
  }, [paints]);
  const result = calculateRecipe(paints, thinner);
  const spectralHex = useMemo(() => mixPigments(paints), [paints]);
  const notify = useStudioNotice();
  const draftError = useRef(false);
  const hasSeededDraft = useRef(Boolean(restoredDraft || initialPaints));
  const previousDraftKey = useRef<string>('');
  useLayoutEffect(() => {
    // While the shared-link question is open, persist nothing: the local
    // draft on disk must stay exactly as it was.
    if (pendingSharedLink) return;
    const shouldPersist = Boolean(
      hasSeededDraft.current || baseline.current !== snapshot,
    );
    const draft: MixDraft | undefined = shouldPersist
      ? {
          paints: paints.map(recipePaintPreservingIdentity),
          thinner,
          preparation,
          primer,
          ...(piece ? { piece } : {}),
          hex: spectralHex,
          ...(origin
            ? {
                origin: {
                  ...origin,
                  testFeedback: dryFeedback,
                  observedHex,
                },
              }
            : {}),
        }
      : undefined;
    const nextKey = draft ? JSON.stringify(draft) : '';
    if (nextKey === previousDraftKey.current) return;
    previousDraftKey.current = nextKey;
    onDraftChange?.(draft);
    try {
      writeMixDraft(draft);
      draftError.current = false;
    } catch {
      if (draft && !draftError.current) {
        draftError.current = true;
        notify(t.mixer.draftSaveError, true);
      }
    }
  }, [
    snapshot,
    paints,
    thinner,
    preparation,
    primer,
    piece,
    spectralHex,
    origin,
    dryFeedback,
    observedHex,
    onDraftChange,
    notify,
    pendingSharedLink,
    t.mixer.draftSaveError,
  ]);
  const [scaleStartId, setScaleStartId] = useState<number>();
  const [scaleEndId, setScaleEndId] = useState<number>();
  const scaleStart =
    paints.find(({ rowId }) => rowId === scaleStartId) ?? paints[0];
  const scaleEnd =
    paints.find(
      ({ rowId }) => rowId === scaleEndId && rowId !== scaleStart?.rowId,
    ) ?? paints.find(({ rowId }) => rowId !== scaleStart?.rowId);
  const pair = useMemo(
    () =>
      paints.length === 2 && paints[0] && paints[1]
        ? ([paints[0], paints[1]] as const)
        : scaleStart && scaleEnd
          ? ([scaleStart, scaleEnd] as const)
          : null,
    [paints, scaleStart, scaleEnd],
  );
  const [preview, setPreview] = useState<'mix' | 'primer'>('mix');
  const previewId = useId();
  const resultSwatchRef = useRef<HTMLDivElement>(null);
  const [selectedStep, setSelectedStep] = useState<number | null>(null);
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const scaleTrigger = useRef<HTMLButtonElement | null>(null);
  const scaleListRef = useRef<HTMLOListElement>(null);
  const [prevPrimerRequest, setPrevPrimerRequest] = useState(0);
  if (primerRequest !== prevPrimerRequest) {
    setPrevPrimerRequest(primerRequest);
    if (primerRequest) {
      setSelectedStep(null);
      setPreview('primer');
    }
  }
  useLayoutEffect(() => {
    if (!primerRequest) return;
    scaleTrigger.current = null;
  }, [primerRequest]);
  const firstColor = pair?.[0].hex;
  const secondColor = pair?.[1].hex;
  useStaggerEntrance(
    scaleListRef,
    'li',
    `${firstColor ?? ''}:${secondColor ?? ''}`,
  );
  const samples = useMemo(() => {
    const firstColor = pair?.[0].hex;
    const secondColor = pair?.[1].hex;
    const firstStrength = pair?.[0].tintingStrength;
    const secondStrength = pair?.[1].tintingStrength;
    if (!firstColor || !secondColor) return [];
    return Array.from({ length: 9 }, (_, step) => {
      const drops = [8 - step, step] as const;
      const hex =
        step === 0
          ? firstColor
          : step === 8
            ? secondColor
            : mixPigments([
                {
                  hex: firstColor,
                  drops: drops[0],
                  tintingStrength: firstStrength,
                },
                {
                  hex: secondColor,
                  drops: drops[1],
                  tintingStrength: secondStrength,
                },
              ]);
      return { drops, hex };
    });
  }, [pair]);
  const sample = selectedStep === null ? undefined : samples[selectedStep];
  useLayoutEffect(() => {
    if (selectedStep !== null) detailTitle.current?.focus();
    else if (scaleTrigger.current) {
      scaleTrigger.current.focus();
      scaleTrigger.current = null;
    }
  }, [selectedStep]);
  function change(rowId: number, patch: Partial<Paint>) {
    const hit = paints.find((p) => p.rowId === rowId);
    if (hit) animateInkRipple(resultSwatchRef.current, patch.hex ?? hit.hex);
    setPaints((old) =>
      old.map((p) => (p.rowId === rowId ? { ...p, ...patch } : p)),
    );
  }
  const [pendingScaleRemoval, setPendingScaleRemoval] = useState(false);

  function resetMix() {
    nextId.current = 3;
    hasSeededDraft.current = false;
    previousDraftKey.current = '';
    // Baseline moves to the clean mix: otherwise (restored draft starts
    // with a null baseline) the persist effect re-saves the default mix
    // as a draft and a reload restores what was just cleared.
    baseline.current = defaultMixSnapshot();
    onDirtyChange?.(false);
    onDraftChange?.(undefined);
    setPaints(defaultMixPaints.map((paint) => ({ ...paint })));
    setPreparation({ application: 'color' });
    setThinner(0);
    setPrimer(undefined);
    setPiece(undefined);
    setOrigin(undefined);
    setDryFeedback(undefined);
    setObservedHex(undefined);
    setDryTestOpen(false);
    setOriginDismissed(false);
    setSelectedStep(null);
    setAdding(false);
    try {
      writeMixDraft();
    } catch {
      /* Ignorar falha ao limpar rascunho local. */
    }
  }
  const originTargetLabel = origin
    ? origin.targetName
      ? `${origin.targetName} (${origin.targetHex.toUpperCase()})`
      : origin.targetHex.toUpperCase()
    : '';
  const originPathLabel = origin?.path
    ? {
        'owned-paint': t.mixer.originPathOwned,
        'mix-owned': t.mixer.originPathMix,
        'buy-paint': t.mixer.originPathBuy,
        'unlock-paint': t.mixer.originPathUnlock,
        correction: t.mixer.originPathCorrection,
        'fresh-mix': t.mixer.originPathMix,
        shared: t.mixer.originPathShare,
      }[origin.path]
    : undefined;
  const feedbackLabels: Record<string, string> = {
    lighter: 'Mais clara',
    darker: 'Mais escura',
    vivid: 'Mais viva',
    muted: 'Menos saturada',
    warmer: 'Mais quente',
    cooler: 'Mais fria',
    match: t.mixer.feedbackMatch,
  };
  const originSourceLabel = !origin
    ? ''
    : origin.source === 'find-colors'
      ? 'Buscar tinta'
      : origin.source === 'share'
        ? 'Link compartilhado'
        : origin.path || origin.currentHex
          ? 'Corrigir mistura'
          : 'Definido aqui';
  const originConfidenceShort = origin?.confidence
    ? {
        good: 'confiança boa',
        high: 'confiança boa',
        approximation: 'confiança aproximada',
        approx: 'confiança aproximada',
        medium: 'confiança aproximada',
        far: 'confiança baixa',
        low: 'confiança baixa',
      }[origin.confidence]
    : undefined;
  const targetDistance = origin
    ? colorDistance(spectralHex, origin.targetHex)
    : undefined;
  const targetDistanceWord =
    targetDistance === undefined
      ? ''
      : targetDistance <= 4
        ? 'perto'
        : targetDistance <= 10
          ? 'aproximação'
          : 'longe';
  const effectiveOrigin = origin
    ? { ...origin, testFeedback: dryFeedback, observedHex }
    : undefined;
  function applyDryFeedback(value: (typeof dryTestFeedback)[number]) {
    // Clicar numa opção já aplica a correção do frame; trocar de
    // opção desfaz a anterior antes, sem empilhar gotas.
    const base = correctionUndo?.paints ?? paints;
    if (value === 'match') {
      setPaints(base);
      setCorrectionUndo(undefined);
      setDryFeedback('match');
      return;
    }
    const index = dryTestCorrectionIndex(base, value);
    setDryFeedback(value);
    if (index === undefined) {
      setPaints(base);
      setCorrectionUndo(undefined);
      return;
    }
    const paint = base[index]!;
    setCorrectionUndo({ paints: base, name: paint.name });
    setPaints(
      base.map((item) =>
        item.rowId === paint.rowId ? { ...item, drops: item.drops + 1 } : item,
      ),
    );
    playStudioSound('success');
  }
  function openTargetDialog() {
    setTargetDraft(origin?.targetHex ?? spectralHex);
    targetDialog.current?.showModal();
  }
  function applyTarget() {
    const hex = targetDraft.trim().toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(hex)) return;
    const distance = colorDistance(spectralHex, hex);
    setOrigin({
      ...(origin ?? { source: 'correction' as const }),
      targetHex: hex,
      targetName: undefined,
      distance,
      confidence:
        distance <= 4 ? 'good' : distance <= 10 ? 'approximation' : 'far',
    });
    setOriginDismissed(false);
    targetDialog.current?.close();
  }
  function openSharedLink() {
    const raw = shareDraft.trim();
    const param = raw.includes('m=')
      ? (new URLSearchParams(raw.slice(raw.indexOf('?') + 1)).get('m') ?? '')
      : raw;
    const formula = param ? decodeMixShareParam(param) : undefined;
    if (!formula) {
      setShareError('Link inválido. Cole o link completo da mistura.');
      return;
    }
    nextId.current = formula.paints.length + 1;
    setPaints(
      formula.paints.map((paint, index) => ({
        ...recipePaintPreservingIdentity(paint),
        rowId: index + 1,
      })),
    );
    setThinner(formula.thinner);
    setPreparation(formula.preparation ?? { application: 'color' });
    setPrimer(formula.primer);
    setPiece(formula.piece);
    setOrigin(formula.origin as MixOrigin | undefined);
    setDryFeedback(formula.origin?.testFeedback as typeof dryFeedback);
    setObservedHex(formula.origin?.observedHex);
    setCorrectionUndo(undefined);
    setSelectedStep(null);
    setShareError('');
    setShareDraft('');
    shareDialog.current?.close();
    notify(t.mixer.sharedLinkConfirm);
  }
  return (
    <>
      <ConfirmDialog
        open={pendingSharedLink}
        title={t.mixer.sharedLinkTitle}
        description={t.mixer.sharedLinkDesc}
        confirmLabel={t.mixer.sharedLinkConfirm}
        cancelLabel={t.mixer.sharedLinkKeep}
        onCancel={declineSharedLink}
        onConfirm={acceptSharedLink}
      />
      <div
        hidden={Boolean(sample) || dryTestOpen}
        className="tool-page mixer-content"
      >
        <StudioHeading
          title={t.pages.mixer.title}
          description={t.pages.mixer.description}
          guide={moduleGuides.mixer}
        />
        <div className="mix-workbench">
          {/* Fixed summary on narrow layouts: the result stays visible
              while editing ingredients below. Visual duplicate of the
              preview output, so it is hidden from assistive tech. */}
          <div className="mix-mobile-summary" aria-hidden="true">
            <span
              className="mix-mobile-summary-swatch"
              style={{ background: spectralHex }}
            />
            <strong>{spectralHex}</strong>
            <span>
              {result.paint} {t.mixer.paintDropsLabel.toLowerCase()}
              {thinner > 0 &&
                ` · ${thinner} ${t.mixer.diluentDropsLabel.toLowerCase()}`}
            </span>
          </div>
          <div className="mix-editor">
            <section className="tool-surface">
              <div className="studio-card-head">
                <div className="mix-title-group">
                  <h2>{t.mixer.step1Title.replace(/^\d+\s*·\s*/, '')}</h2>
                </div>
              </div>
              {origin && !originDismissed ? (
                <div className="mix-origin-line-wrap">
                  <button
                    type="button"
                    className="mix-origin-line"
                    aria-expanded={originDetailsOpen}
                    aria-label={t.mixer.originAria}
                    onClick={() => setOriginDetailsOpen((open) => !open)}
                  >
                    <span>
                      Origem: {originSourceLabel} ·{' '}
                      {origin.targetHex.toUpperCase()}
                      {originConfidenceShort
                        ? ` · ${originConfidenceShort}`
                        : ''}
                    </span>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                  {originDetailsOpen && (
                    <div className="mix-origin-details">
                      <p>
                        {origin.source === 'share'
                          ? t.mixer.sharedOriginNote
                          : origin.source === 'find-colors'
                            ? formatMessage(t.mixer.originFindColorsNote, {
                                target: originTargetLabel,
                              })
                            : origin.source === 'correction' &&
                                origin.currentHex
                              ? formatMessage(t.mixer.originCorrectionNote, {
                                  drops: origin.currentDrops ?? '',
                                  current: origin.currentHex.toUpperCase(),
                                  target: originTargetLabel,
                                })
                              : formatMessage(t.mixer.originFreshNote, {
                                  target: originTargetLabel,
                                })}
                      </p>
                      {originPathLabel && <p>{originPathLabel}</p>}
                      {typeof origin.distance === 'number' && (
                        <p>
                          {formatMessage(t.mixer.originDistance, {
                            distance: origin.distance.toFixed(1),
                          })}
                        </p>
                      )}
                      <div className="mix-origin-detail-actions">
                        {onFindTarget &&
                          (origin.path || origin.source === 'find-colors') && (
                            <button
                              type="button"
                              className="tool-secondary"
                              onClick={() =>
                                onFindTarget(
                                  origin.targetHex,
                                  origin.targetName,
                                )
                              }
                            >
                              {t.mixer.openFindColors}
                            </button>
                          )}
                        {onOpenCel &&
                          (origin.path || origin.source === 'find-colors') && (
                            <button
                              type="button"
                              className="tool-secondary"
                              onClick={() =>
                                onOpenCel(origin.targetHex, origin.targetName)
                              }
                            >
                              {t.mixer.openCelShading}
                            </button>
                          )}
                        <button
                          type="button"
                          className="tool-secondary"
                          aria-label={t.mixer.closeOriginAria}
                          onClick={() => setOriginDismissed(true)}
                        >
                          {t.common.close}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="mix-origin-line"
                  onClick={openTargetDialog}
                >
                  <span>Sem alvo definido</span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              )}
              {adding && (
                <fieldset className="ingredient-add">
                  <legend className="sr-only">
                    {t.mixer.ingredientLabel} {paints.length + 1}
                  </legend>
                  <CatalogPicker
                    selected={{
                      name: t.mixer.newPaintName,
                      brand: '',
                      hex: '#ffffff',
                    }}
                    action={t.mixer.closeSearch}
                    fallbackDetails={t.mixer.chooseCatalog}
                    initiallyOpen
                    onDismiss={() => {
                      setAdding(false);
                      addButton.current?.focus();
                    }}
                    onSelect={(paint) => {
                      const rowId = nextId.current++;
                      focusPaint.current = rowId;
                      animateInkRipple(resultSwatchRef.current, paint.hex);
                      setPaints((current) => [
                        ...current,
                        { ...paint, rowId, drops: 1 },
                      ]);
                    }}
                  />
                </fieldset>
              )}
              <div className="mix-ingredients" ref={ingredients}>
                {paints.map((p, i) => (
                  <fieldset
                    key={p.rowId}
                    data-paint-id={p.rowId}
                    className="ingredient"
                  >
                    <legend className="sr-only">
                      {t.mixer.ingredientLabel} {i + 1}
                    </legend>
                    <div className="ingredient-paint">
                      <CatalogPicker
                        selected={{
                          name: p.name,
                          brand: paintBrandLabel(p.brand),
                          hex: p.hex,
                          code: p.code,
                          range: p.range,
                        }}
                        fallbackDetails={
                          p.name === t.mixer.newPaintName
                            ? t.mixer.chooseCatalog
                            : t.mixer.sampleColor
                        }
                        onSelect={(paint) =>
                          change(p.rowId, {
                            ...paint,
                            tintingStrength:
                              (paint as { tintingStrength?: number })
                                .tintingStrength ?? 1,
                          })
                        }
                      />
                    </div>
                    <div className="quantity ingredient-quantity">
                      <DropStepper
                        value={p.drops}
                        min={1}
                        label={formatMessage(t.mixer.dropsLabel, {
                          index: i + 1,
                        })}
                        decreaseLabel={formatMessage(
                          t.mixer.decreaseDropsAria,
                          { index: i + 1 },
                        )}
                        increaseLabel={formatMessage(
                          t.mixer.increaseDropsAria,
                          { index: i + 1 },
                        )}
                        onChange={(drops) => change(p.rowId, { drops })}
                      />
                    </div>
                    <button
                      type="button"
                      className="ingredient-menu-button"
                      aria-expanded={openPaintDetails === p.rowId}
                      aria-label={formatMessage(t.mixer.paintDetails, {
                        index: i + 1,
                      })}
                      onClick={() =>
                        setOpenPaintDetails((current) =>
                          current === p.rowId ? undefined : p.rowId,
                        )
                      }
                    >
                      <MoreHorizontal size={20} aria-hidden="true" />
                    </button>
                    {openPaintDetails === p.rowId && (
                      <div className="ingredient-menu-panel">
                        <label className="ingredient-strength">
                          <span>
                            {formatMessage(t.mixer.tintingStrengthLabel, {
                              index: i + 1,
                            })}
                            <small>{t.mixer.tintingStrengthHint}</small>
                          </span>
                          <input
                            type="number"
                            min={0.1}
                            max={5}
                            step={0.1}
                            value={p.tintingStrength ?? 1}
                            onChange={(event) => {
                              const value = Number(event.target.value);
                              if (
                                Number.isFinite(value) &&
                                value >= 0.1 &&
                                value <= 5
                              ) {
                                change(p.rowId, { tintingStrength: value });
                              }
                            }}
                          />
                        </label>
                        {paints.length > 1 && (
                          <button
                            type="button"
                            className="tool-secondary ingredient-remove"
                            aria-label={formatMessage(t.mixer.removePaintAria, {
                              index: i + 1,
                            })}
                            onClick={() => {
                              focusPaint.current = (
                                paints[i + 1] ?? paints[i - 1]
                              )?.rowId;
                              setOpenPaintDetails(undefined);
                              setPaints((old) =>
                                old.filter((item) => item.rowId !== p.rowId),
                              );
                            }}
                          >
                            <Trash2 size={17} aria-hidden="true" />
                            Remover tinta
                          </button>
                        )}
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>
              <div className="mix-add-row">
                <button
                  type="button"
                  className="tool-secondary mix-add-paint"
                  disabled={paints.length >= 100}
                  ref={addButton}
                  aria-expanded={adding}
                  onClick={() => setAdding((open) => !open)}
                >
                  {t.mixer.addPaint}
                </button>
              </div>
            </section>
            <section className="tool-surface mix-application-panel">
              <h2>{t.dilution.sectionAria}</h2>
              <DilutionControls
                paints={paints}
                totalDrops={result.paint}
                preparation={preparation}
                thinner={thinner}
                primer={primer ?? defaultPrimer}
                onPrimerChange={setPrimer}
                onChange={(next, drops) => {
                  setPreparation(next);
                  setThinner(drops);
                }}
              />
            </section>
          </div>
          {pair && (
            <section className="tool-surface mix-scale">
              <h2>{t.mixer.scaleTitle}</h2>
              {paints.length > 2 && (
                <div className="mix-scale-paints">
                  <label>
                    {t.mixer.scaleStart}
                    <select
                      value={pair[0].rowId}
                      onChange={(event) => {
                        setScaleStartId(Number(event.target.value));
                        setScaleEndId(pair[1].rowId);
                      }}
                    >
                      {paints
                        .filter(({ rowId }) => rowId !== pair[1].rowId)
                        .map((paint) => (
                          <option key={paint.rowId} value={paint.rowId}>
                            {paint.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    {t.mixer.scaleEnd}
                    <select
                      value={pair[1].rowId}
                      onChange={(event) =>
                        setScaleEndId(Number(event.target.value))
                      }
                    >
                      {paints
                        .filter(({ rowId }) => rowId !== pair[0].rowId)
                        .map((paint) => (
                          <option key={paint.rowId} value={paint.rowId}>
                            {paint.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </div>
              )}
              <p>
                Escolha um tom para comparar com a mistura atual. A seleção não
                altera as gotas.
              </p>
              <ol
                ref={scaleListRef}
                aria-label={formatMessage(t.mixer.scaleAria, {
                  from: pair[0].name,
                  to: pair[1].name,
                })}
              >
                {samples.map(({ hex }, step) => {
                  const isCurrent = colorDistance(hex, spectralHex) < 0.5;
                  return (
                    <li key={step}>
                      <button
                        type="button"
                        className="scale-sample"
                        aria-current={isCurrent || undefined}
                        aria-label={formatMessage(t.mixer.scaleSampleAria, {
                          hex,
                          first: 8 - step,
                          second: step,
                        })}
                        onClick={(event) => {
                          scaleTrigger.current = event.currentTarget;
                          setSelectedStep(step);
                        }}
                      >
                        <span
                          className="scale-sample-swatch"
                          style={{ background: hex }}
                          aria-hidden="true"
                        >
                          {isCurrent && <Check size={20} aria-hidden="true" />}
                        </span>
                        <small>{hex.toUpperCase()}</small>
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="mix-scale-current" role="status">
                {(() => {
                  const step = samples.findIndex(
                    ({ hex }) => colorDistance(hex, spectralHex) < 0.5,
                  );
                  return step >= 0
                    ? `Tom ${step + 1} de 9 · ${spectralHex.toUpperCase()} · Mistura atual`
                    : formatMessage(t.mixer.scaleCurrent, {
                        hex: spectralHex,
                        drops: paints.map((paint) => paint.drops).join('·'),
                      });
                })()}
              </p>
              {paints.length === 2 &&
                pair &&
                result.paint > 2 &&
                result.paint < 20000 && (
                  <label className="mix-ratio">
                    <span>
                      {t.mixer.proportionLabel}{' '}
                      <strong>
                        {pair[0].drops} : {pair[1].drops}
                      </strong>
                    </span>
                    <input
                      type="range"
                      min={Math.max(1, result.paint - 10000)}
                      max={Math.min(10000, result.paint - 1)}
                      value={pair[1].drops}
                      style={
                        {
                          '--range-fill': rangeFillPercent(
                            pair[1].drops,
                            Math.max(1, result.paint - 10000),
                            Math.min(10000, result.paint - 1),
                          ),
                        } as CSSProperties
                      }
                      onChange={(event) => {
                        const secondDrops = Number(event.target.value);
                        setPaints([
                          { ...pair[0], drops: result.paint - secondDrops },
                          { ...pair[1], drops: secondDrops },
                        ]);
                      }}
                    />
                  </label>
                )}
            </section>
          )}
          <section
            className="tool-surface mix-preview"
            aria-label={t.mixer.previewAria}
          >
            <div className="studio-card-head">
              <h2>{t.mixer.previewTitle}</h2>
            </div>
            <div
              className="mix-preview-tabs"
              role="tablist"
              aria-label={t.mixer.previewTypeAria}
              onKeyDown={(event) => {
                if (
                  !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(
                    event.key,
                  )
                )
                  return;
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 'mix'
                    : event.key === 'End'
                      ? 'primer'
                      : preview === 'mix'
                        ? 'primer'
                        : 'mix';
                setPreview(next);
                event.currentTarget
                  .querySelector<HTMLButtonElement>(
                    '[data-preview="' + next + '"]',
                  )
                  ?.focus();
              }}
            >
              {(['mix', 'primer'] as const).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  data-preview={tab}
                  role="tab"
                  id={previewId + '-tab-' + tab}
                  aria-selected={preview === tab}
                  aria-controls={previewId + '-panel-' + tab}
                  tabIndex={preview === tab ? 0 : -1}
                  onClick={() => setPreview(tab)}
                >
                  {tab === 'mix'
                    ? t.mixer.previewTabMix
                    : t.mixer.previewTabPrimer}
                </button>
              ))}
            </div>
            <div className="mix-preview-views">
              <div
                role="tabpanel"
                id={previewId + '-panel-mix'}
                aria-labelledby={previewId + '-tab-mix'}
                className="mix-preview-panel"
                inert={preview !== 'mix'}
              >
                <p className="mix-result-line" role="status">
                  {t.mixer.resultEstimated} · {result.paint}{' '}
                  {result.paint === 1 ? 'gota de tinta' : 'gotas de tinta'}
                  {thinner > 0
                    ? `, mais ${thinner} de diluente`
                    : ', sem diluente'}
                </p>
                <div className="mix-comparator">
                  <figure className="mix-compare-figure">
                    <div
                      ref={resultSwatchRef}
                      className="mix-result-swatch"
                      style={{ background: spectralHex }}
                    >
                      <span className="mix-ink-ripple" aria-hidden="true" />
                    </div>
                    <figcaption>
                      <span>{t.mixer.previewTabMix}</span>
                      <output aria-live="polite">
                        {spectralHex.toUpperCase()}
                      </output>
                    </figcaption>
                  </figure>
                  <figure className="mix-compare-figure">
                    <div
                      className={
                        origin
                          ? 'mix-result-swatch mix-target-swatch'
                          : 'mix-result-swatch mix-target-empty'
                      }
                      style={
                        origin ? { background: origin.targetHex } : undefined
                      }
                      aria-hidden="true"
                    />
                    <figcaption>
                      <span>
                        {origin
                          ? `${t.mixer.targetLabel} · ${originSourceLabel}`
                          : 'Sem alvo'}
                      </span>
                      <output>
                        {origin ? origin.targetHex.toUpperCase() : '—'}
                      </output>
                    </figcaption>
                  </figure>
                </div>
                {origin && targetDistance !== undefined ? (
                  <>
                    <p className="mix-comparator-distance" role="status">
                      Distância estimada do alvo: {targetDistanceWord} (
                      {targetDistance.toFixed(1)}). Confira no teste seco antes
                      de pintar a peça.
                    </p>
                    <p className="mix-target-origin">
                      Alvo {origin.targetHex.toUpperCase()}, de{' '}
                      {originSourceLabel}
                      {originConfidenceShort
                        ? `, ${originConfidenceShort}`
                        : ''}
                      :{' '}
                      {targetDistance <= 10
                        ? 'cor próxima, não idêntica.'
                        : 'cor distante da mistura, não idêntica.'}
                    </p>
                    <div className="mix-target-actions">
                      <button
                        type="button"
                        className="tool-secondary"
                        onClick={() => {
                          setOrigin(undefined);
                          setOriginDetailsOpen(false);
                        }}
                      >
                        Remover alvo
                      </button>
                      <button
                        type="button"
                        className="tool-secondary"
                        onClick={openTargetDialog}
                      >
                        Trocar alvo
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <p className="mix-comparator-distance" role="status">
                      Sem alvo para comparar. A prévia mostra só a cor estimada
                      da sua mistura.
                    </p>
                    <button
                      type="button"
                      className="tool-secondary mix-define-target"
                      onClick={openTargetDialog}
                    >
                      Definir alvo
                    </button>
                  </>
                )}
                <NearestPaint
                  hex={spectralHex}
                  onFindSimilar={
                    onFindSimilar
                      ? (paint) =>
                          onFindSimilar(
                            paint.hex,
                            `${paint.name} (${paint.brand})`,
                          )
                      : undefined
                  }
                />
              </div>
              <div
                role="tabpanel"
                id={previewId + '-panel-primer'}
                aria-labelledby={previewId + '-tab-primer'}
                inert={preview !== 'primer'}
              >
                <PrimerPreview
                  hex={spectralHex}
                  setup={primer ?? defaultPrimer}
                  onChange={setPrimer}
                />
              </div>
            </div>
          </section>
          <section
            className="tool-surface mix-carry"
            aria-label="Levar adiante"
          >
            <h2>Levar adiante</h2>
            <div className="mix-carry-group">
              <h3>Usar agora</h3>
              <div className="mix-carry-actions">
                <PieceEstimate
                  paints={paints}
                  thinner={thinner}
                  diluentName={
                    preparation.diluent === 'water'
                      ? t.dilution.waterOption
                      : preparation.diluent === 'medium'
                        ? t.dilution.mediumOption
                        : preparation.diluent === 'airbrush-thinner'
                          ? t.dilution.airbrushThinnerOption
                          : undefined
                  }
                  piece={piece}
                  defaultCoats={primer?.layers}
                  onChange={setPiece}
                />
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => {
                    // Sem alvo prévio, o teste seco cria a origem com a
                    // cor atual: feedback e HEX observado precisam ir
                    // para o rascunho e para a receita salva.
                    setOrigin(
                      (current) =>
                        current ?? {
                          source: 'correction',
                          path: 'mix-owned',
                          targetHex: spectralHex,
                        },
                    );
                    setDryTestOpen(true);
                  }}
                >
                  {t.mixer.dryTestTitle}
                </button>
              </div>
            </div>
            <div className="mix-carry-group">
              <h3>Compartilhar</h3>
              <div className="mix-carry-actions">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={async () => {
                    const payload = {
                      paints: paints.map(recipePaintPreservingIdentity),
                      thinner,
                      hex: spectralHex,
                      preparation,
                      primer,
                    };
                    let shareUrl: string;
                    try {
                      shareUrl = `${window.location.origin}/misturar-tintas?m=${encodeMixShareParam(payload)}`;
                    } catch {
                      notify(t.mixer.shareLinkTooLong, true);
                      return;
                    }
                    try {
                      await copyTextToClipboard(shareUrl);
                      notify(t.mixer.shareLinkCopied);
                    } catch {
                      notify(t.mixer.shareLinkError, true);
                    }
                  }}
                >
                  {t.mixer.copyShareLink}
                </button>
                <button
                  type="button"
                  className="tool-secondary"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setShareError('');
                    shareDialog.current?.showModal();
                  }}
                >
                  Abrir mistura de um link
                </button>
              </div>
            </div>
            <div className="mix-carry-group">
              <h3>Sair daqui</h3>
              <div className="mix-carry-actions">
                {onOpenAtelier && (
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={onOpenAtelier}
                  >
                    {t.shortcuts.atelier.title}
                  </button>
                )}
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={async () => {
                    try {
                      const result = await addPaintsToBudgetDraft(
                        paints.map((paint) => ({
                          brand: paint.brand || 'Mistura',
                          name: paint.name,
                          code: paint.code,
                          range: paint.range,
                        })),
                      );
                      notify(
                        result.added
                          ? t.mixer.mixPaintsAddedToBudget
                          : t.common.budgetPaintsAlready,
                      );
                      onOpenBudget?.();
                    } catch {
                      notify(t.common.budgetUpdateError, true);
                    }
                  }}
                >
                  {t.common.takeToBudget}
                </button>
                {onCorrect && (
                  <button
                    type="button"
                    id="correct-current-mix"
                    className="tool-secondary"
                    onClick={() =>
                      onCorrect(
                        spectralHex,
                        result.paint,
                        paints.map(recipePaintPreservingIdentity),
                      )
                    }
                  >
                    {t.mixer.correctThisMix}
                  </button>
                )}
                <SaveRecipe
                  origin={effectiveOrigin}
                  paints={paints}
                  thinner={thinner}
                  preparation={preparation}
                  primer={primer}
                  piece={piece}
                  active={active}
                  onOpenAtelier={onOpenAtelier}
                  onSaved={() => {
                    baseline.current = snapshot;
                    hasSeededDraft.current = false;
                    previousDraftKey.current = '';
                    onDirtyChange?.(false);
                    onDraftChange?.(undefined);
                    try {
                      writeMixDraft();
                    } catch {
                      /* A receita já foi salva. */
                    }
                  }}
                  hex={spectralHex}
                />
              </div>
            </div>
            <button
              type="button"
              className="mix-clear"
              onClick={() => setConfirmClear(true)}
            >
              {t.mixer.clearMixConfirm}
            </button>
            <ConfirmDialog
              open={confirmClear}
              title={t.mixer.clearMixTitle}
              description={t.mixer.clearMixDesc}
              confirmLabel={t.mixer.clearMixConfirm}
              cancelLabel={t.common.cancel}
              onCancel={() => setConfirmClear(false)}
              onConfirm={() => {
                setConfirmClear(false);
                setCorrectionUndo(undefined);
                resetMix();
              }}
            />
          </section>
        </div>
      </div>
      {dryTestOpen && !sample && (
        <div className="tool-page mixer-content dry-test-page">
          <StudioHeading
            title={t.pages.mixer.title}
            description={t.pages.mixer.description}
            guide={moduleGuides.mixer}
          />
          <div className="dry-test-grid">
            <section className="tool-surface dry-test-main">
              <h2>{t.mixer.dryTestTitle}</h2>
              <p>
                Faça uma amostra pequena, deixe secar por completo e compare com
                a cor que você quer.
              </p>
              <div className="mix-comparator">
                <figure className="mix-compare-figure">
                  <div
                    className="mix-result-swatch"
                    style={{ background: spectralHex }}
                    aria-hidden="true"
                  />
                  <figcaption>
                    <span>Na tela</span>
                    <output>{spectralHex.toUpperCase()}</output>
                  </figcaption>
                </figure>
                <figure className="mix-compare-figure">
                  <div
                    className="mix-result-swatch"
                    style={{
                      background:
                        observedHex ??
                        (() => {
                          const value = spectralHex.replace('#', '');
                          const channel = (index: number) =>
                            Math.round(
                              Number.parseInt(
                                value.slice(index, index + 2),
                                16,
                              ) * 0.82,
                            )
                              .toString(16)
                              .padStart(2, '0');
                          return `#${channel(0)}${channel(2)}${channel(4)}`;
                        })(),
                    }}
                    aria-hidden="true"
                  />
                  <figcaption>
                    <span>Depois de seca</span>
                    <output>
                      {(
                        observedHex ??
                        (() => {
                          const value = spectralHex.replace('#', '');
                          const channel = (index: number) =>
                            Math.round(
                              Number.parseInt(
                                value.slice(index, index + 2),
                                16,
                              ) * 0.82,
                            )
                              .toString(16)
                              .padStart(2, '0');
                          return `#${channel(0)}${channel(2)}${channel(4)}`;
                        })()
                      ).toUpperCase()}
                    </output>
                  </figcaption>
                </figure>
              </div>
              <label className="dry-observed-field">
                {t.mixer.observedHexLabel}
                <span className="mix-observed-hex">
                  <input
                    type="color"
                    aria-label={t.mixer.observedHexLabel}
                    value={observedHex ?? spectralHex}
                    onChange={(event) => setObservedHex(event.target.value)}
                  />
                  <input
                    type="text"
                    inputMode="text"
                    placeholder="#rrggbb"
                    value={observedHex ?? ''}
                    onChange={(event) => {
                      const value = event.target.value.trim();
                      if (/^#[0-9a-f]{6}$/i.test(value)) {
                        setObservedHex(value.toLowerCase());
                      } else if (!value) {
                        setObservedHex(undefined);
                      }
                    }}
                  />
                  {observedHex && (
                    <button
                      type="button"
                      className="tool-secondary"
                      onClick={() => setObservedHex(undefined)}
                    >
                      {t.mixer.observedHexClear}
                    </button>
                  )}
                </span>
              </label>
            </section>
            <section
              className="tool-surface dry-test-actions"
              aria-label={t.mixer.feedbackLabel}
            >
              <h2>Depois de seca, a amostra ficou...</h2>
              <div className="dry-feedback-grid">
                {dryTestFeedback
                  .filter((value) => value !== 'match')
                  .map((value) => (
                    <button
                      type="button"
                      key={value}
                      className={
                        dryFeedback === value
                          ? 'tool-primary'
                          : 'tool-secondary'
                      }
                      aria-pressed={dryFeedback === value}
                      onClick={() => applyDryFeedback(value)}
                    >
                      {feedbackLabels[value]}
                    </button>
                  ))}
              </div>
              <button
                type="button"
                className={
                  dryFeedback === 'match' ? 'tool-primary' : 'tool-secondary'
                }
                aria-pressed={dryFeedback === 'match'}
                onClick={() => applyDryFeedback('match')}
              >
                {t.mixer.feedbackMatch}
              </button>
              {!correctionUndo && (
                <button
                  type="button"
                  className="tool-secondary dry-back"
                  onClick={() => setDryTestOpen(false)}
                >
                  {t.mixer.scaleBack}
                </button>
              )}
            </section>
          </div>
          <p className="dry-test-note" role="note">
            <Info size={18} aria-hidden="true" />
            <span>
              Amostras digitais e misturas aproximadas. Teste em uma amostra
              antes de pintar.
            </span>
          </p>
          {dryFeedback === 'match' && (
            <p className="dry-test-note" role="status">
              {t.mixer.correctionMatch}
            </p>
          )}
          {dryFeedback &&
            dryFeedback !== 'match' &&
            !correctionUndo &&
            paints.length < 2 && (
              <p className="dry-test-note" role="status">
                {t.mixer.correctionUnavailable}
              </p>
            )}
          {correctionUndo && dryFeedback && (
            <section className="tool-surface dry-correction-panel">
              <div className="dry-correction-copy">
                <h2>Correção aplicada</h2>
                <p role="status">
                  Você marcou “{feedbackLabels[dryFeedback]?.toLowerCase()}”. +1
                  gota de {correctionUndo.name}:{' '}
                  {paints
                    .map((paint) => `${paint.name} ${paint.drops}`)
                    .join(' · ')}
                  . Prévia úmida {spectralHex.toUpperCase()}
                  {origin
                    ? `, distância estimada ao alvo ${origin.targetHex.toUpperCase()}: ${colorDistance(mixPigments(correctionUndo.paints), origin.targetHex).toFixed(1)} → ${colorDistance(spectralHex, origin.targetHex).toFixed(1)}`
                    : ''}
                  . Confira numa nova amostra.
                </p>
              </div>
              <div className="dry-correction-actions">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => {
                    setPaints(correctionUndo.paints);
                    setCorrectionUndo(undefined);
                    setDryFeedback(undefined);
                  }}
                >
                  {t.mixer.undoCorrection}
                </button>
                <button
                  type="button"
                  className="tool-primary"
                  onClick={() => setDryTestOpen(false)}
                >
                  {t.mixer.scaleBack}
                </button>
              </div>
            </section>
          )}
        </div>
      )}
      <StudioDialog
        dialogRef={targetDialog}
        title={origin ? 'Trocar alvo' : 'Definir alvo'}
      >
        <div className="mix-target-dialog">
          <label>
            Cor do alvo
            <span className="mix-observed-hex">
              <input
                type="color"
                aria-label="Cor do alvo"
                value={
                  /^#[0-9a-f]{6}$/i.test(targetDraft)
                    ? targetDraft
                    : spectralHex
                }
                onChange={(event) => setTargetDraft(event.target.value)}
              />
              <input
                type="text"
                inputMode="text"
                placeholder="#rrggbb"
                aria-label="HEX do alvo"
                value={targetDraft}
                onChange={(event) => setTargetDraft(event.target.value)}
              />
            </span>
          </label>
          <div className="studio-dialog-actions pg-actions pg-actions--pair">
            <button
              type="button"
              className="tool-secondary"
              onClick={() => targetDialog.current?.close()}
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="tool-primary"
              disabled={!/^#[0-9a-f]{6}$/i.test(targetDraft.trim())}
              onClick={applyTarget}
            >
              {origin ? 'Trocar alvo' : 'Definir alvo'}
            </button>
          </div>
        </div>
      </StudioDialog>
      <StudioDialog dialogRef={shareDialog} title="Abrir mistura de um link">
        <div className="mix-target-dialog">
          <label>
            Link da mistura
            <input
              type="text"
              inputMode="url"
              placeholder="Cole o link compartilhado"
              value={shareDraft}
              onChange={(event) => setShareDraft(event.target.value)}
            />
          </label>
          {shareError && <p role="alert">{shareError}</p>}
          <div className="studio-dialog-actions pg-actions pg-actions--pair">
            <button
              type="button"
              className="tool-secondary"
              onClick={() => shareDialog.current?.close()}
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="tool-primary"
              disabled={!shareDraft.trim()}
              onClick={openSharedLink}
            >
              Abrir mistura
            </button>
          </div>
        </div>
      </StudioDialog>
      {sample && pair && (
        <section
          className="scale-detail tool-surface"
          aria-labelledby="scale-detail-title"
        >
          <button
            className="tool-secondary"
            onClick={() => setSelectedStep(null)}
          >
            <AnimatedIcon icon={ArrowLeft} anim="slide" /> {t.mixer.scaleBack}
          </button>
          <h1 id="scale-detail-title" tabIndex={-1} ref={detailTitle}>
            {t.mixer.previewTabMix} {sample.hex}
          </h1>
          <div className="scale-detail-grid">
            <div
              className="mix-result-swatch"
              style={{ background: sample.hex }}
              aria-hidden="true"
            />
            <div>
              <h2>{t.mixer.scaleRatioTitle}</h2>
              {(() => {
                const resulting = applyScaleSample(
                  paints,
                  pair[0].rowId,
                  pair[1].rowId,
                  sample.drops,
                );
                const percentages = scaleFormulaPercentages(
                  paints,
                  pair[0].rowId,
                  pair[1].rowId,
                  sample.drops,
                );
                const removed =
                  sample.drops[0] === 0
                    ? pair[0]
                    : sample.drops[1] === 0
                      ? pair[1]
                      : undefined;
                const percent = new Intl.NumberFormat(
                  prefs.language === 'pt'
                    ? 'pt-BR'
                    : prefs.language === 'es'
                      ? 'es-ES'
                      : 'en-US',
                  { maximumFractionDigits: 1 },
                );
                const applySample = () => {
                  setPaints(resulting);
                  setSelectedStep(null);
                  setPendingScaleRemoval(false);
                  playStudioSound('success');
                  notify(t.mixer.appliedRatioNotice);
                };
                return (
                  <>
                    <dl className="scale-detail-recipe">
                      {resulting.map((paint) => (
                        <div key={paint.rowId}>
                          <dt>
                            <span
                              style={{ background: paint.hex }}
                              aria-hidden="true"
                            />
                            <div className="scale-ingredient-identity">
                              <strong>{paint.name}</strong>
                              <small>
                                {[
                                  paintBrandLabel(paint.brand) ||
                                    t.mixer.sampleColor,
                                  paint.range,
                                  paint.code,
                                  paint.hex.toUpperCase(),
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </small>
                            </div>
                          </dt>
                          <dd>
                            {paint.drops}{' '}
                            {paint.drops === 1
                              ? t.common.dropSingular
                              : t.common.dropsPlural}{' '}
                            ·{' '}
                            {percent.format(percentages.get(paint.rowId) ?? 0)}%
                          </dd>
                        </div>
                      ))}
                    </dl>
                    {removed && (
                      <p role="status">
                        {formatMessage(t.mixer.scaleRemoveWarning, {
                          name: removed.name,
                        })}
                      </p>
                    )}
                    <p className="muted">{t.mixer.scaleWholeFormulaNote}</p>
                    <button
                      type="button"
                      className="tool-primary"
                      onClick={() =>
                        removed ? setPendingScaleRemoval(true) : applySample()
                      }
                    >
                      {t.mixer.applyRatioBtn}
                    </button>
                    <ConfirmDialog
                      open={pendingScaleRemoval && Boolean(removed)}
                      title={
                        removed
                          ? formatMessage(t.mixer.scaleRemoveConfirmTitle, {
                              name: removed.name,
                            })
                          : ''
                      }
                      description={
                        removed
                          ? formatMessage(t.mixer.scaleRemoveConfirmDesc, {
                              name: removed.name,
                            })
                          : ''
                      }
                      confirmLabel={t.mixer.scaleRemoveConfirm}
                      cancelLabel={t.common.cancel}
                      onCancel={() => setPendingScaleRemoval(false)}
                      onConfirm={applySample}
                    />
                  </>
                );
              })()}
            </div>
          </div>
          <div className="pg-actions">
            <button
              type="button"
              className="tool-secondary"
              onClick={() => setSelectedStep(null)}
            >
              <AnimatedIcon icon={ArrowLeft} anim="slide" /> {t.mixer.scaleBack}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
