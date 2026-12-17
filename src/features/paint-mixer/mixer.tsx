import {
  writeMixDraft,
  type MixDraft,
} from '../../infrastructure/mix-draft-store';
import { useStudioNotice } from '../../ui/studio-notice';
import { defaultPrimer, type PrimerSetup } from '../../domain/color/primer';
import { DilutionControls } from './dilution-controls';
import type { Preparation } from '../../domain/color/dilution';
import { DropStepper } from './drop-stepper';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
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
import { DismissibleGuideSteps } from '../../ui/empty-guide-steps';
import { CatalogPicker } from '../../ui/catalog-picker';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { StudioHeading } from '../../ui/studio-heading';
import { moduleGuides } from '../../domain/module-guides';
import { animateInkRipple, useStaggerEntrance } from '../../ui/studio-motion';
import { calculateRecipe } from '../../domain/color/recipe';
import '../../ui/tool-panels.css';
import './recipe.css';
import { mixPigments } from '../../domain/color/spectral-mix';
import { SaveRecipe } from './save-recipe';
import { NearestPaint } from './nearest-paint';
import { PrimerPreview } from './primer-preview';
import {
  paintBrandLabel,
  recipePaint,
  type MixOriginNote,
  type RecipePaint,
} from '../../domain/color/saved-recipe';
import {
  defaultMixPaints,
  defaultMixSnapshot,
  mixFormula,
  mixSnapshot,
  type MixPaint,
} from './mix-snapshot';
type Paint = MixPaint;
export function Mixer({
  initialPaints,
  initialThinner = 0,
  initialPreparation,
  initialPrimer,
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
}: {
  initialPaints?: RecipePaint[];
  initialThinner?: number;
  initialPreparation?: Preparation;
  initialPrimer?: PrimerSetup;
  initialOrigin?: MixOriginNote;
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
} = {}) {
  const { t } = useStudioPreferences();
  const [originBanner, setOriginBanner] = useState<MixOriginNote | undefined>(
    // With a saved draft present, a shared link is pending confirmation:
    // do not claim the draft on screen came from the link.
    () =>
      sharedLink && restoredDraft
        ? restoredDraft.origin
        : (restoredDraft?.origin ?? initialOrigin),
  );
  const [paints, setPaints] = useState<Paint[]>(
    () =>
      (restoredDraft?.paints ?? initialPaints)?.map((p, i) => ({
        ...recipePaint(p),
        id: i + 1,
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
          ({ application: restoredDraft.thinner ? 'brush' : 'color' } as Preparation),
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
        ...recipePaint(paint),
        id: index + 1,
      })),
    );
    setThinner(initialThinner);
    setPreparation(
      initialPreparation ??
        ({ application: initialThinner ? 'brush' : 'color' } as Preparation),
    );
    setPrimer(initialPrimer);
    setOriginBanner(initialOrigin);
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
  const snapshot = mixSnapshot(paints, preparation, thinner, primer);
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
          paints: paints.map(recipePaint),
          thinner,
          preparation,
          primer,
          hex: spectralHex,
          ...(originBanner ? { origin: originBanner } : {}),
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
        notify(
          'O navegador não conseguiu guardar o rascunho para a próxima visita.',
          true,
        );
      }
    }
  }, [
    snapshot,
    paints,
    thinner,
    preparation,
    primer,
    spectralHex,
    originBanner,
    onDraftChange,
    notify,
    pendingSharedLink,
  ]);
  const [scaleStartId, setScaleStartId] = useState<number>();
  const [scaleEndId, setScaleEndId] = useState<number>();
  const scaleStart = paints.find(({ id }) => id === scaleStartId) ?? paints[0];
  const scaleEnd =
    paints.find(({ id }) => id === scaleEndId && id !== scaleStart?.id) ??
    paints.find(({ id }) => id !== scaleStart?.id);
  const pair =
    paints.length === 2 && paints[0] && paints[1]
      ? ([paints[0], paints[1]] as const)
      : scaleStart && scaleEnd
        ? ([scaleStart, scaleEnd] as const)
        : null;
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
  const firstStrength = pair?.[0].tintingStrength;
  const secondStrength = pair?.[1].tintingStrength;
  useStaggerEntrance(
    scaleListRef,
    'li',
    `${firstColor ?? ''}:${secondColor ?? ''}`,
  );
  const samples = useMemo(() => {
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
  }, [firstColor, secondColor, firstStrength, secondStrength]);
  const sample = selectedStep === null ? undefined : samples[selectedStep];
  useLayoutEffect(() => {
    if (selectedStep !== null) detailTitle.current?.focus();
    else if (scaleTrigger.current) {
      scaleTrigger.current.focus();
      scaleTrigger.current = null;
    }
  }, [selectedStep]);
  function change(id: number, patch: Partial<Paint>) {
    const hit = paints.find((p) => p.id === id);
    if (hit) animateInkRipple(resultSwatchRef.current, patch.hex ?? hit.hex);
    setPaints((old) => old.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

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
    setOriginBanner(undefined);
    setSelectedStep(null);
    setAdding(false);
    try {
      writeMixDraft();
    } catch {
      /* Ignorar falha ao limpar rascunho local. */
    }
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
      <div hidden={Boolean(sample)} className="tool-page mixer-content">
        <StudioHeading
          title={t.pages.mixer.title}
          description={t.pages.mixer.description}
          guide={moduleGuides.mixer}
        />
        <DismissibleGuideSteps
          guide={t.guides.mixer}
          storageKey="minipaint:guide-seen:mixer"
          dismissLabel={t.guideUnderstand}
        />
        {originBanner && (
          <aside
            className="tool-surface mix-origin-banner"
            role="status"
            aria-label="Origem do cálculo"
          >
            <div className="mix-origin-swatches" aria-hidden="true">
              {originBanner.currentHex && (
                <>
                  <span style={{ background: originBanner.currentHex }} />
                  <ArrowRight size={14} />
                </>
              )}
              <span style={{ background: originBanner.targetHex }} />
            </div>
            <div className="mix-origin-copy">
              <strong>{t.mixer.originTitle}</strong>
              <span>
                {originBanner.source === 'share'
                  ? t.mixer.sharedOriginNote
                  : originBanner.source === 'correction' && originBanner.currentHex
                    ? `Cálculo gerado a partir de ${originBanner.currentDrops ?? ''} gotas de ${originBanner.currentHex} para aproximar ${originBanner.targetName ? `${originBanner.targetName} (${originBanner.targetHex})` : originBanner.targetHex}.`
                    : `Receita limpa calculada para chegar em ${originBanner.targetName ? `${originBanner.targetName} (${originBanner.targetHex})` : originBanner.targetHex}.`}
              </span>
            </div>
            <button
              type="button"
              className="tool-secondary mix-origin-dismiss"
              aria-label="Fechar aviso de origem"
              onClick={() => setOriginBanner(undefined)}
            >
              <X size={15} aria-hidden="true" />
              Fechar
            </button>
          </aside>
        )}
        <div className="mix-workbench">
          <div className="mix-editor">
            <section className="tool-surface">
              <div className="studio-card-head">
                <div className="mix-title-group">
                  <h2>{t.mixer.step1Title}</h2>
                </div>
                <button
                  type="button"
                  className="tool-secondary"
                  disabled={paints.length >= 100}
                  ref={addButton}
                  aria-expanded={adding}
                  onClick={() => setAdding((open) => !open)}
                >
                  <Plus size={18} aria-hidden="true" /> {t.mixer.addPaint}
                </button>
              </div>
              {adding && (
                <fieldset className="ingredient-add">
                  <legend className="sr-only">
                    {t.mixer.ingredientLabel} {paints.length + 1}
                  </legend>
                  <CatalogPicker
                    selected={{ name: 'Nova tinta', brand: '', hex: '#ffffff' }}
                    action={t.mixer.closeSearch}
                    fallbackDetails={t.mixer.chooseCatalog}
                    initiallyOpen
                    onDismiss={() => {
                      setAdding(false);
                      addButton.current?.focus();
                    }}
                    onSelect={(paint) => {
                      const id = nextId.current++;
                      focusPaint.current = id;
                      animateInkRipple(resultSwatchRef.current, paint.hex);
                      setPaints((current) => [
                        ...current,
                        { ...paint, id, drops: 1 },
                      ]);
                    }}
                  />
                </fieldset>
              )}
              <div className="mix-ingredients" ref={ingredients}>
                {paints.map((p, i) => (
                  <fieldset
                    key={p.id}
                    data-paint-id={p.id}
                    className="ingredient"
                  >
                    <legend className="sr-only">
                      {t.mixer.ingredientLabel} {i + 1}
                    </legend>
                    <div className="ingredient-paint">
                      <CatalogPicker
                        selected={{ ...p, brand: paintBrandLabel(p.brand) }}
                        fallbackDetails={
                          p.name === 'Nova tinta'
                            ? t.mixer.chooseCatalog
                            : t.mixer.sampleColor
                        }
                        onSelect={(paint) =>
                          change(p.id, {
                            ...paint,
                            tintingStrength: 1,
                          })
                        }
                      />

                      {paints.length > 1 && (
                        <button
                          className="ingredient-remove"
                          aria-label={'Remover tinta ' + (i + 1)}
                          onClick={() => {
                            focusPaint.current = (
                              paints[i + 1] ?? paints[i - 1]
                            )?.id;
                            setPaints((old) =>
                              old.filter((item) => item.id !== p.id),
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
                        label={'Quantidade de gotas da tinta ' + (i + 1)}
                        decreaseLabel={'Diminuir gotas da tinta ' + (i + 1)}
                        increaseLabel={'Aumentar gotas da tinta ' + (i + 1)}
                        onChange={(drops) => change(p.id, { drops })}
                      />
                    </div>
                  </fieldset>
                ))}
              </div>
              <DilutionControls
                paints={paints}
                totalDrops={result.paint}
                preparation={preparation}
                thinner={thinner}
                onChange={(next, drops) => {
                  setPreparation(next);
                  setThinner(drops);
                }}
              />
            </section>
          </div>
          <section
            className="tool-surface mix-preview"
            aria-label="Prévia da mistura"
          >
            <div className="studio-card-head">
              <h2>{t.mixer.previewTitle}</h2>
            </div>
            <div
              className="mix-preview-tabs"
              role="tablist"
              aria-label="Tipo de prévia"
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
                      key={p.id}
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
                <dl className="mix-drop-summary" aria-label="Gotas da mistura">
                  <div>
                    <dt>
                      <Droplet aria-hidden="true" size={16} /> Tinta
                    </dt>
                    <dd>
                      <strong>{result.paint}</strong>{' '}
                      {result.paint === 1 ? 'gota' : 'gotas'}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      <Pipette aria-hidden="true" size={16} /> Diluente
                    </dt>
                    <dd>
                      <strong>{thinner}</strong>{' '}
                      {thinner === 1 ? 'gota' : 'gotas'}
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
              <div className="mix-actions-secondary">
                <button
                  type="button"
                  className="tool-secondary tool-compact mix-action-btn"
                  onClick={resetMix}
                >
                  <RotateCcw size={15} aria-hidden="true" /> {t.common.clearMix}
                </button>
                <button
                  type="button"
                  className="tool-secondary tool-compact mix-action-btn"
                  onClick={async () => {
                    const payload = {
                      paints: paints.map(recipePaint),
                      thinner,
                      hex: spectralHex,
                      preparation,
                      primer,
                    };
                    const shareUrl = `${window.location.origin}/misturar-tintas?m=${encodeMixShareParam(payload)}`;
                    try {
                      await copyTextToClipboard(shareUrl);
                      notify(t.mixer.shareLinkCopied);
                    } catch {
                      notify(t.mixer.shareLinkError, true);
                    }
                  }}
                >
                  <Link2 size={15} aria-hidden="true" /> {t.mixer.copyShareLink}
                </button>
                {onOpenAtelier && (
                  <button
                    type="button"
                    className="tool-secondary tool-compact mix-action-btn"
                    onClick={onOpenAtelier}
                  >
                    {t.shortcuts.atelier.title}
                  </button>
                )}
                {onCorrect && (
                  <button
                    type="button"
                    id="correct-current-mix"
                    className="tool-secondary tool-compact mix-action-btn"
                    onClick={() =>
                      onCorrect(spectralHex, result.paint, paints.map(recipePaint))
                    }
                  >
                    {t.mixer.correctThisMix}
                  </button>
                )}
              </div>
              <SaveRecipe
                paints={paints}
                thinner={thinner}
                preparation={preparation}
                primer={primer}
                active={active}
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
          </section>
          {pair && (
            <section className="tool-surface mix-scale">
              <h2>{t.mixer.scaleTitle}</h2>
              {paints.length > 2 && (
                <div className="mix-scale-paints">
                  <label>
                    {t.mixer.scaleStart}
                    <select
                      value={pair[0].id}
                      onChange={(event) => {
                        setScaleStartId(Number(event.target.value));
                        setScaleEndId(pair[1].id);
                      }}
                    >
                      {paints
                        .filter(({ id }) => id !== pair[1].id)
                        .map((paint) => (
                          <option key={paint.id} value={paint.id}>
                            {paint.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    {t.mixer.scaleEnd}
                    <select
                      value={pair[1].id}
                      onChange={(event) =>
                        setScaleEndId(Number(event.target.value))
                      }
                    >
                      {paints
                        .filter(({ id }) => id !== pair[0].id)
                        .map((paint) => (
                          <option key={paint.id} value={paint.id}>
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
                aria-label={`Escala de ${pair[0].name} até ${pair[1].name}`}
              >
                {samples.map(({ hex }, step) => (
                  <li key={step}>
                    <button
                      type="button"
                      className="scale-sample"
                      aria-label={`Ver mistura ${hex}, ${8 - step} para ${step} gotas`}
                      onClick={(event) => {
                        scaleTrigger.current = event.currentTarget;
                        setSelectedStep(step);
                      }}
                    >
                      <span style={{ background: hex }} aria-hidden="true" />
                      <small>{hex}</small>
                    </button>
                  </li>
                ))}
              </ol>
            </section>
          )}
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
            <ArrowLeft size={18} aria-hidden="true" /> Voltar à mistura
          </button>
          <h1 id="scale-detail-title" tabIndex={-1} ref={detailTitle}>
            Mistura {sample.hex}
          </h1>
          <div className="scale-detail-grid">
            <div
              className="mix-result-swatch"
              style={{ background: sample.hex }}
              aria-hidden="true"
            />
            <div>
              <h2>Proporção da amostra</h2>
              <dl className="scale-detail-recipe">
                {pair.map((paint, index) => {
                  const drops = sample.drops[index] ?? 0;
                  return (
                    <div key={paint.id}>
                      <dt>
                        <span
                          style={{ background: paint.hex }}
                          aria-hidden="true"
                        />
                        <div className="scale-ingredient-identity">
                          <strong>{paint.name}</strong>
                          <small>
                            {[
                              paintBrandLabel(paint.brand) || 'Cor de exemplo',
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
                        {drops} {drops === 1 ? 'gota' : 'gotas'} ·{' '}
                        {drops * 12.5}%
                      </dd>
                    </div>
                  );
                })}
              </dl>
              <p className="muted">
                Prévia estimada em 8 gotas de tinta. Sua fórmula em edição fica
                preservada.
              </p>
              <button
                type="button"
                className="tool-primary"
                onClick={() => {
                  const firstId = pair[0].id;
                  const secondId = pair[1].id;
                  setPaints((old) =>
                    old.map((item) => {
                      if (item.id === firstId) {
                        return { ...item, drops: Math.max(0, sample.drops[0]) };
                      }
                      if (item.id === secondId) {
                        return { ...item, drops: Math.max(0, sample.drops[1]) };
                      }
                      return item;
                    }),
                  );
                  setSelectedStep(null);
                  playStudioSound('success');
                  notify(t.mixer.appliedRatioNotice);
                }}
              >
                {t.mixer.applyRatioBtn}
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
