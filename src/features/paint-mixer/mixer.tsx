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
  Droplet,
  Link2,
  Pipette,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  encodeMixShareParam,
  mixFormulasEqual,
} from '../../domain/color/share-link';
import { ConfirmDialog } from '../../ui/studio-dialog';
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
          ...(origin ? { origin } : {}),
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
  const originConfidenceLabel = origin?.confidence
    ? {
        good: t.mixer.originConfidenceGood,
        high: t.mixer.originConfidenceGood,
        approximation: t.mixer.originConfidenceApprox,
        approx: t.mixer.originConfidenceApprox,
        medium: t.mixer.originConfidenceApprox,
        far: t.mixer.originConfidenceFar,
        low: t.mixer.originConfidenceFar,
      }[origin.confidence]
    : undefined;
  const correctionIndex = dryTestCorrectionIndex(paints, origin?.testFeedback);
  const correctionPaint =
    correctionIndex === undefined ? undefined : paints[correctionIndex];
  const correctionHex = correctionPaint
    ? mixPigments(
        paints.map((paint) =>
          paint.rowId === correctionPaint.rowId
            ? { ...paint, drops: paint.drops + 1 }
            : paint,
        ),
      )
    : undefined;
  const feedbackLabels: Record<string, string> = {
    lighter: t.mixer.feedbackLighter,
    darker: t.mixer.feedbackDarker,
    vivid: t.mixer.feedbackVivid,
    muted: t.mixer.feedbackMuted,
    warmer: t.mixer.feedbackWarmer,
    cooler: t.mixer.feedbackCooler,
    match: t.mixer.feedbackMatch,
  };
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
      <div hidden={Boolean(sample)} className="tool-page mixer-content">
        <StudioHeading
          title={t.pages.mixer.title}
          description={t.pages.mixer.description}
          guide={moduleGuides.mixer}
        />
        {origin && !originDismissed && (
          <aside
            className="pg-panel mix-origin-banner"
            role="status"
            aria-label={t.mixer.originAria}
          >
            <div className="mix-origin-line">
              <span
                className="mix-origin-swatch"
                style={{ background: origin.targetHex }}
                aria-hidden="true"
              />
              <strong>
                {formatMessage(t.mixer.originLine, {
                  target: originTargetLabel,
                })}
                {originConfidenceLabel ? ` · ${originConfidenceLabel}` : ''}
              </strong>
              <button
                type="button"
                className="tool-secondary"
                aria-expanded={originDetailsOpen}
                onClick={() => setOriginDetailsOpen((open) => !open)}
              >
                {originDetailsOpen
                  ? t.mixer.originHideDetails
                  : t.mixer.originDetails}
              </button>
            </div>
            {originDetailsOpen && (
              <div className="mix-origin-details">
                <p>
                  {origin.source === 'share'
                    ? t.mixer.sharedOriginNote
                    : origin.source === 'find-colors'
                      ? formatMessage(t.mixer.originFindColorsNote, {
                          target: originTargetLabel,
                        })
                      : origin.source === 'correction' && origin.currentHex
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
                <div className="pg-actions pg-actions--row">
                  {onFindTarget &&
                    (origin.path || origin.source === 'find-colors') && (
                      <button
                        type="button"
                        className="tool-secondary"
                        onClick={() =>
                          onFindTarget(origin.targetHex, origin.targetName)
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
                    <X size={16} aria-hidden="true" />
                    {t.common.close}
                  </button>
                </div>
              </div>
            )}
          </aside>
        )}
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

                      {paints.length > 1 && (
                        <button
                          className="ingredient-remove"
                          aria-label={formatMessage(t.mixer.removePaintAria, {
                            index: i + 1,
                          })}
                          onClick={() => {
                            focusPaint.current = (
                              paints[i + 1] ?? paints[i - 1]
                            )?.rowId;
                            setPaints((old) =>
                              old.filter((item) => item.rowId !== p.rowId),
                            );
                          }}
                        >
                          <Trash2 size={17} aria-hidden="true" />
                        </button>
                      )}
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
                      className="tool-secondary ingredient-details-toggle"
                      aria-expanded={openPaintDetails === p.rowId}
                      onClick={() =>
                        setOpenPaintDetails((current) =>
                          current === p.rowId ? undefined : p.rowId,
                        )
                      }
                    >
                      {formatMessage(t.mixer.paintDetails, { index: i + 1 })}
                    </button>
                    {openPaintDetails === p.rowId && (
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
                  <AnimatedIcon icon={Plus} /> {t.mixer.addPaint}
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
              <p>{t.mixer.scaleHint}</p>
              <ol
                ref={scaleListRef}
                aria-label={formatMessage(t.mixer.scaleAria, {
                  from: pair[0].name,
                  to: pair[1].name,
                })}
              >
                {samples.map(({ hex }, step) => (
                  <li key={step}>
                    <button
                      type="button"
                      className="scale-sample"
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
                      <span style={{ background: hex }} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ol>
              <p className="mix-scale-current" role="status">
                {formatMessage(t.mixer.scaleCurrent, {
                  hex: spectralHex,
                  drops: paints.map((paint) => paint.drops).join('·'),
                })}
              </p>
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
                {origin?.targetHex ? (
                  <div className="mix-comparator">
                    <div
                      ref={resultSwatchRef}
                      className="mix-result-swatch"
                      style={{ background: spectralHex }}
                    >
                      <span className="mix-ink-ripple" aria-hidden="true" />
                      <output aria-live="polite">
                        <span>
                          {t.mixer.previewTabMix} · {t.mixer.resultEstimated}
                        </span>{' '}
                        {spectralHex}{' '}
                        <small className="mix-output-drops">
                          · {result.paint}{' '}
                          {result.paint === 1
                            ? t.common.dropSingular
                            : t.common.dropsPlural}
                        </small>
                      </output>
                    </div>
                    <div
                      className="mix-result-swatch mix-target-swatch"
                      style={{ background: origin.targetHex }}
                    >
                      <output>
                        <span>{t.mixer.targetLabel}</span>{' '}
                        {origin.targetName ? `${origin.targetName} ` : ''}
                        {origin.targetHex.toUpperCase()}
                      </output>
                    </div>
                    <p className="mix-comparator-distance" role="status">
                      {formatMessage(t.mixer.originDistance, {
                        distance: colorDistance(
                          spectralHex,
                          origin.targetHex,
                        ).toFixed(1),
                      })}
                      {originConfidenceLabel
                        ? ` · ${originConfidenceLabel}`
                        : ''}
                    </p>
                  </div>
                ) : (
                  <div
                    ref={resultSwatchRef}
                    className="mix-result-swatch"
                    style={{ background: spectralHex }}
                  >
                    <span className="mix-ink-ripple" aria-hidden="true" />
                    <output aria-live="polite">
                      <span>{t.mixer.resultEstimated}</span> {spectralHex}{' '}
                      <small className="mix-output-drops">
                        · {result.paint}{' '}
                        {result.paint === 1
                          ? t.common.dropSingular
                          : t.common.dropsPlural}
                      </small>
                    </output>
                  </div>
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
                <div className="mix-proportions" aria-hidden="true">
                  {paints.map((p) => (
                    <span
                      key={p.rowId}
                      style={{ background: p.hex, flexGrow: p.drops }}
                    />
                  ))}
                </div>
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
                <dl
                  className="mix-drop-summary"
                  aria-label={t.mixer.dropsSummaryAria}
                >
                  <div>
                    <dt>
                      <Droplet aria-hidden="true" size={16} />{' '}
                      {t.mixer.paintDropsLabel}
                    </dt>
                    <dd>
                      <strong>{result.paint}</strong>{' '}
                      {result.paint === 1
                        ? t.common.dropSingular
                        : t.common.dropsPlural}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <Pipette aria-hidden="true" size={16} />{' '}
                      {t.mixer.diluentDropsLabel}
                    </dt>
                    <dd>
                      <strong>{thinner}</strong>{' '}
                      {thinner === 1
                        ? t.common.dropSingular
                        : t.common.dropsPlural}
                    </dd>
                  </div>
                </dl>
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
            <div className="mix-actions">
              <SaveRecipe
                origin={origin}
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
            <section className="mix-dry-test" aria-label={t.mixer.dryTestTitle}>
              <h3>{t.mixer.dryTestTitle}</h3>
              <p className="muted">{t.mixer.dryTestHint}</p>
              {!origin ? (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() =>
                    setOrigin({
                      source: 'correction',
                      path: 'mix-owned',
                      targetHex: spectralHex,
                    })
                  }
                >
                  {t.mixer.dryTestStart}
                </button>
              ) : (
                <div className="mix-dry-test-controls">
                  <label>
                    {t.mixer.feedbackLabel}
                    <select
                      value={origin.testFeedback ?? ''}
                      onChange={(event) => {
                        setCorrectionUndo(undefined);
                        setOrigin({
                          ...origin,
                          testFeedback: (event.target.value ||
                            undefined) as typeof origin.testFeedback,
                        });
                      }}
                    >
                      <option value="">{t.mixer.feedbackNone}</option>
                      {dryTestFeedback.map((value) => (
                        <option key={value} value={value}>
                          {feedbackLabels[value]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    {t.mixer.observedHexLabel}
                    <span className="mix-observed-hex">
                      <input
                        type="color"
                        aria-label={t.mixer.observedHexLabel}
                        value={origin.observedHex ?? spectralHex}
                        onChange={(event) =>
                          setOrigin({
                            ...origin,
                            observedHex: event.target.value,
                          })
                        }
                      />
                      <input
                        type="text"
                        inputMode="text"
                        placeholder="#rrggbb"
                        value={origin.observedHex ?? ''}
                        onChange={(event) => {
                          const value = event.target.value.trim();
                          if (/^#[0-9a-f]{6}$/i.test(value)) {
                            setOrigin({
                              ...origin,
                              observedHex: value.toLowerCase(),
                            });
                          } else if (!value) {
                            setOrigin({ ...origin, observedHex: undefined });
                          }
                        }}
                      />
                      {origin.observedHex && (
                        <button
                          type="button"
                          className="tool-secondary"
                          onClick={() =>
                            setOrigin({ ...origin, observedHex: undefined })
                          }
                        >
                          {t.mixer.observedHexClear}
                        </button>
                      )}
                    </span>
                  </label>
                  {origin.testFeedback === 'match' && (
                    <p role="status">{t.mixer.correctionMatch}</p>
                  )}
                  {origin.testFeedback &&
                    origin.testFeedback !== 'match' &&
                    !correctionPaint &&
                    !correctionUndo && (
                      <p role="status">{t.mixer.correctionUnavailable}</p>
                    )}
                  {correctionPaint && correctionHex && !correctionUndo && (
                    <div className="mix-dry-correction">
                      <p>
                        {formatMessage(t.mixer.correctionSuggestion, {
                          name: correctionPaint.name,
                        })}
                      </p>
                      <div className="mix-dry-before-after">
                        <span>
                          <i
                            className="pg-swatch-fill"
                            style={{ background: spectralHex }}
                            aria-hidden="true"
                          />
                          {t.mixer.beforeLabel} {spectralHex}
                        </span>
                        <span>
                          <i
                            className="pg-swatch-fill"
                            style={{ background: correctionHex }}
                            aria-hidden="true"
                          />
                          {t.mixer.afterLabel} {correctionHex}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="tool-primary"
                        onClick={() => {
                          setCorrectionUndo({
                            paints,
                            name: correctionPaint.name,
                          });
                          change(correctionPaint.rowId, {
                            drops: correctionPaint.drops + 1,
                          });
                          playStudioSound('success');
                        }}
                      >
                        {t.mixer.applyCorrection}
                      </button>
                    </div>
                  )}
                  {correctionUndo && (
                    <div className="mix-dry-correction">
                      <p role="status">
                        {formatMessage(t.mixer.correctionApplied, {
                          name: correctionUndo.name,
                        })}
                      </p>
                      <button
                        type="button"
                        className="tool-secondary"
                        onClick={() => {
                          setPaints(correctionUndo.paints);
                          setCorrectionUndo(undefined);
                        }}
                      >
                        {t.mixer.undoCorrection}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </section>
          </section>
          <section className="tool-surface mix-carry">
            <div className="mix-carry-actions">
              <div className="pg-actions pg-actions--row">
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
                      // Encoding validates the same limits decoding
                      // enforces; an oversized mix fails here with a
                      // clear message instead of a dead link.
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
                  <AnimatedIcon icon={Link2} size={16} anim="tilt" />{' '}
                  {t.mixer.copyShareLink}
                </button>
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
              </div>
              <button
                type="button"
                className="tool-danger mix-clear"
                onClick={() => setConfirmClear(true)}
              >
                <AnimatedIcon icon={RotateCcw} size={16} anim="tilt" />{' '}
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
            </div>
          </section>
        </div>
      </div>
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
