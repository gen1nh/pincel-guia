import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Camera,
  Droplet,
  ImagePlus,
  Pipette,
  RotateCcw,
} from 'lucide-react';
import { useCatalog } from '../../infrastructure/use-catalog';
import {
  customPaintToCatalogPaint,
  resolveOwnedPaints,
  useCustomPaints,
  useOwnedPaints,
} from '../../infrastructure/use-owned-paints';
import {
  matchPaints,
  type ColorErrorDirection,
  type MixConfidence,
} from '../../domain/color/match';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import type {
  MixOriginNote,
  RecipePaint,
} from '../../domain/color/saved-recipe';
import type { CorrectionAddition } from '../../domain/color/correct';
import { usePaintCalculation } from './use-paint-calculation';
import type { CorrectionRequest, ErrorDirectionKey } from './paint-calculation';
import { ColorField } from '../../ui/color-field';
import { CatalogPicker } from '../../ui/catalog-picker';
import { FilterBar } from '../../ui/filter-bar';
import { useStudioNotice } from '../../ui/studio-notice';
import { CatalogStatus } from '../../ui/catalog-status';
import { StudioLoader } from '../../ui/studio-loader';
import { useStaggerEntrance } from '../../ui/studio-motion';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { formatMessage } from '../../domain/i18n';
import {
  decodeImageBitmap,
  drawCanvasLoupe,
  ImageDecodeError,
  pointerCanvasCoords,
  readCanvasSample,
  type SampleMode,
} from './canvas-sample';
import './image-extractor.css';

type PickRole = 'current' | 'target';

function mergeRecipePaints(
  base: readonly RecipePaint[],
  additions: readonly CorrectionAddition[],
): RecipePaint[] {
  const merged = base.map((item) => ({ ...item }));
  for (const { paint, drops } of additions) {
    const existing = merged.find(
      (item) =>
        item.name === paint.name &&
        item.brand === paint.brand &&
        item.hex === paint.hex,
    );
    if (existing) existing.drops += drops;
    else merged.push({ ...paint, drops });
  }
  return merged;
}

export type CorrectorRequest = {
  /** Stable identity: each id is consumed exactly once. */
  id?: string | number;
  /** Where the correction came from (mixer, image, search, local…). */
  origin?: 'mixer' | 'image' | 'search' | 'local' | (string & {});
  hex: string;
  targetHex?: string;
  drops?: number;
  paints?: RecipePaint[];
};

type SubmittedCorrection = {
  current: string;
  target: string;
  amount: number;
  brand: string;
  ownedOnly: boolean;
  currentPaint?: CatalogPaint;
  targetPaint?: CatalogPaint;
  basePaints?: RecipePaint[];
  baseHex?: string;
  calculation: CorrectionRequest;
};

type ConfidenceKind = 'good' | 'medium' | 'low' | 'far';

function confidenceKind(
  confidence: MixConfidence | undefined,
  distance: number,
  reachable: boolean | undefined,
): ConfidenceKind {
  if (reachable === false) return 'far';
  if (confidence === 'good') return 'good';
  if (confidence === 'approximation') return 'medium';
  if (confidence === 'far') return 'far';
  if (distance <= 4) return 'good';
  if (distance <= 9) return 'medium';
  if (distance <= 14) return 'low';
  return 'far';
}

export function Corrector({
  request,
  onRequestConsumed,
  onMix,
}: {
  request?: CorrectorRequest;
  onRequestConsumed?: (id: string | number) => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
}) {
  const { t } = useStudioPreferences();
  const notify = useStudioNotice();
  const [current, setCurrent] = useState('#b83232');
  const [target, setTarget] = useState('#d46b26');
  const [currentPaint, setCurrentPaint] = useState<CatalogPaint>();
  const [targetPaint, setTargetPaint] = useState<CatalogPaint>();
  const [drops, setDrops] = useState('5');
  const [brand, setBrand] = useState('');
  const [ownedOnlyOverride, setOwnedOnlyOverride] = useState<boolean | null>(
    null,
  );
  const owned = useOwnedPaints();
  const custom = useCustomPaints();
  const ownedOnly = ownedOnlyOverride ?? owned.size > 0;
  const [submitted, setSubmitted] = useState<SubmittedCorrection | null>(null);
  const [appliedOrigin, setAppliedOrigin] = useState<string | undefined>();
  const [consumedIds, setConsumedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [basePaints, setBasePaints] = useState<RecipePaint[] | undefined>();
  const [baseHex, setBaseHex] = useState<string | undefined>();
  const [sampleMode, setSampleMode] = useState<SampleMode>('area');
  const [hoverPoint, setHoverPoint] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const loupeCanvas = useRef<HTMLCanvasElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const adjustmentsRef = useRef<HTMLUListElement>(null);
  const freshRef = useRef<HTMLElement>(null);
  const filterGroup = useRef<HTMLDivElement>(null);
  const resultsGridRef = useRef<HTMLUListElement>(null);
  const catalog = useCatalog();
  const { paints, status, brands, retry } = catalog;
  const [hasCalculated, setHasCalculated] = useState(false);
  const amount = Number(drops);
  const maximum = Math.max(10000, request?.drops ?? 0);
  const validAmount =
    Number.isInteger(amount) && amount >= 1 && amount <= maximum;
  const ownedPaints = useMemo(
    () => resolveOwnedPaints(paints, owned, custom.paints),
    [paints, owned, custom.paints],
  );
  const candidatePool = useMemo(() => {
    const source = ownedOnly
      ? ownedPaints
      : [
          ...paints,
          ...custom.paints
            .filter((paint) => !owned.has(paint.id))
            .map(customPaintToCatalogPaint),
        ];
    return brand ? source.filter((paint) => paint.brand === brand) : source;
  }, [ownedOnly, ownedPaints, paints, custom.paints, owned, brand]);
  const calculation = submitted?.calculation ?? null;
  const stale = Boolean(
    submitted &&
    (submitted.current.toLowerCase() !== current.toLowerCase() ||
      submitted.target.toLowerCase() !== target.toLowerCase() ||
      submitted.amount !== amount ||
      submitted.brand !== brand ||
      submitted.ownedOnly !== ownedOnly),
  );
  const {
    results,
    loading: calculating,
    failed: calculationFailed,
  } = usePaintCalculation(calculation);
  const [lastResults, setLastResults] = useState<typeof results>(undefined);
  if (results && results !== lastResults) {
    setLastResults(results);
  }
  const displayResults =
    submitted && hasCalculated ? (results ?? lastResults) : undefined;
  useStaggerEntrance(
    resultsGridRef,
    '.correction-card',
    `${calculation?.current ?? ''}:${calculation?.target ?? ''}:${displayResults?.adjustments.length ?? 0}`,
  );

  const photoCanvas = useRef<HTMLCanvasElement>(null);
  const photoGeneration = useRef(0);
  const [photoReady, setPhotoReady] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [pickRole, setPickRole] = useState<PickRole>('current');
  const [hoverHex, setHoverHex] = useState<string | null>(null);
  const [sampledSpots, setSampledSpots] = useState<{
    current?: { x: number; y: number };
    target?: { x: number; y: number };
  }>({});
  const [prevRequest, setPrevRequest] = useState<typeof request>(undefined);
  if (request !== prevRequest) {
    setPrevRequest(request);
    const requestKey =
      request?.id !== undefined ? String(request.id) : undefined;
    // Single consumption by identity: a new external request always
    // wins over local edits; the same id never reapplies.
    if (request && (requestKey === undefined || !consumedIds.has(requestKey))) {
      if (requestKey !== undefined) {
        setConsumedIds((ids) => new Set(ids).add(requestKey));
      }
      if (request.drops !== undefined) {
        setCurrent(request.hex);
        setCurrentPaint(undefined);
        setDrops(String(Math.max(1, Math.round(request.drops))));
        setBasePaints(request.paints);
        setBaseHex(request.hex);
        if (request.targetHex) {
          setTarget(request.targetHex);
          setTargetPaint(undefined);
        }
      } else if (request.targetHex) {
        setCurrent(request.hex);
        setCurrentPaint(undefined);
        setTarget(request.targetHex);
        setTargetPaint(undefined);
        setBasePaints(undefined);
        setBaseHex(undefined);
      } else {
        setTarget(request.hex);
        setTargetPaint(undefined);
        setBasePaints(undefined);
        setBaseHex(undefined);
      }
      setHasCalculated(false);
      setLastResults(undefined);
      setSubmitted(null);
      setAppliedOrigin(request.origin ?? 'local');
    }
  }

  useEffect(() => {
    if (request?.id !== undefined && consumedIds.has(String(request.id))) {
      onRequestConsumed?.(request.id);
    }
  }, [request, consumedIds, onRequestConsumed]);

  useEffect(() => {
    const src = photoCanvas.current;
    const dst = loupeCanvas.current;
    if (!hoverPoint || !src || !dst || !photoReady) return;
    drawCanvasLoupe(dst, src, hoverPoint.x, hoverPoint.y);
  }, [hoverPoint, photoReady]);

  // Paste a reference while this tool is visible and not typing.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      const node = event.target as HTMLElement | null;
      if (
        node &&
        (node.tagName === 'INPUT' ||
          node.tagName === 'TEXTAREA' ||
          node.isContentEditable)
      ) {
        return;
      }
      const section = sectionRef.current;
      if (!section || section.getClientRects().length === 0) return;
      const file = [...(event.clipboardData?.files ?? [])].find((item) =>
        item.type.startsWith('image/'),
      );
      if (file) {
        event.preventDefault();
        void loadPhoto(file);
      }
    }
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
    // loadPhoto is stable enough via refs/state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hoverMatch = useMemo(() => {
    if (!hoverHex || !paints.length) return undefined;
    return matchPaints(hoverHex, paints, 1)[0];
  }, [hoverHex, paints]);

  function updateBrand(next: string) {
    setBrand(next);
  }

  function updateOwnedOnly(next: boolean) {
    setOwnedOnlyOverride(next);
  }

  function decodeErrorMessage(error: unknown) {
    if (error instanceof ImageDecodeError) {
      switch (error.code) {
        case 'too-large':
          return t.imageExtractor.errorTooLarge;
        case 'too-many-pixels':
          return t.imageExtractor.errorTooManyPixels;
        case 'heic-unsupported':
          return t.imageExtractor.errorHeic;
        default:
          return t.imageExtractor.errorDecode;
      }
    }
    return t.imageExtractor.errorDecode;
  }

  function confidenceLabel(kind: ConfidenceKind): string {
    switch (kind) {
      case 'good':
        return t.correctorExtra.confidenceGood;
      case 'medium':
        return t.correctorExtra.confidenceMedium;
      case 'low':
        return t.correctorExtra.confidenceLow;
      default:
        return t.correctorExtra.confidenceFar;
    }
  }

  function directionLabel(
    direction: ColorErrorDirection | ErrorDirectionKey[] | undefined,
  ): string {
    if (!direction) return t.correctorExtra.directionClose;
    if (Array.isArray(direction)) {
      const keyLabels: Record<ErrorDirectionKey, string> = {
        lighter: t.correctorExtra.directionLighter,
        darker: t.correctorExtra.directionDarker,
        moreVivid: t.correctorExtra.directionMoreSaturated,
        lessSaturated: t.correctorExtra.directionLessSaturated,
        warmer: t.correctorExtra.directionWarmer,
        cooler: t.correctorExtra.directionCooler,
        close: t.correctorExtra.directionClose,
      };
      const first = direction.find((key) => key !== 'close') ?? direction[0];
      return first ? keyLabels[first] : t.correctorExtra.directionClose;
    }
    const candidates: { magnitude: number; label: string }[] = [];
    if (direction.lightness !== 'similar') {
      candidates.push({
        magnitude: Math.abs(direction.deltaLightness),
        label:
          direction.lightness === 'lighter'
            ? t.correctorExtra.directionLighter
            : t.correctorExtra.directionDarker,
      });
    }
    if (direction.chroma !== 'similar') {
      candidates.push({
        magnitude: Math.abs(direction.deltaChroma),
        label:
          direction.chroma === 'more-vivid'
            ? t.correctorExtra.directionMoreSaturated
            : t.correctorExtra.directionLessSaturated,
      });
    }
    if (direction.warmth !== 'similar') {
      candidates.push({
        magnitude: 0.01,
        label:
          direction.warmth === 'warmer'
            ? t.correctorExtra.directionWarmer
            : t.correctorExtra.directionCooler,
      });
    }
    candidates.sort((a, b) => b.magnitude - a.magnitude);
    return candidates[0]?.label ?? t.correctorExtra.directionClose;
  }

  function originLabel(origin: string): string {
    switch (origin) {
      case 'mixer':
        return t.corrector.originMixer;
      case 'image':
        return t.corrector.originImage;
      case 'search':
        return t.corrector.originSearch;
      case 'local':
        return t.corrector.originLocal;
      default:
        return origin;
    }
  }

  async function loadPhoto(file: File) {
    const token = ++photoGeneration.current;
    try {
      const bitmap = await decodeImageBitmap(file);
      if (token !== photoGeneration.current) {
        bitmap.close();
        return;
      }
      setPhotoReady(true);
      setPhotoOpen(true);
      requestAnimationFrame(() => {
        try {
          const canvas = photoCanvas.current;
          if (!canvas || token !== photoGeneration.current) return;
          const scale = Math.min(
            1,
            960 / Math.max(bitmap.width, bitmap.height),
          );
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          setSampledSpots({});
          setHoverHex(null);
        } finally {
          bitmap.close();
        }
      });
    } catch (error) {
      if (token === photoGeneration.current) {
        notify(decodeErrorMessage(error), true);
      }
    }
  }

  function sampleAt(
    coords: { x: number; y: number },
    el: HTMLCanvasElement,
    role: PickRole,
    announce: boolean,
    exact = false,
  ): string | null {
    const ctx = el.getContext('2d');
    if (!ctx) return null;
    const sampled = readCanvasSample(
      ctx,
      el,
      coords.x,
      coords.y,
      exact ? 'point' : sampleMode,
    );
    if (!sampled.hex) {
      if (announce) setAnnouncement(t.imageExtractor.transparentPoint);
      return null;
    }
    const xPct = (100 * (coords.x + 0.5)) / el.width;
    const yPct = (100 * (coords.y + 0.5)) / el.height;
    if (role === 'current') {
      setCurrent(sampled.hex);
      setCurrentPaint(undefined);
      setSampledSpots((prev) => ({ ...prev, current: { x: xPct, y: yPct } }));
    } else {
      setTarget(sampled.hex);
      setTargetPaint(undefined);
      setSampledSpots((prev) => ({ ...prev, target: { x: xPct, y: yPct } }));
    }
    if (announce) {
      setAnnouncement(
        formatMessage(t.imageExtractor.lockedColor, {
          hex: sampled.hex.toUpperCase(),
        }),
      );
    }
    return sampled.hex;
  }

  function samplePhoto(
    clientX: number,
    clientY: number,
    el: HTMLCanvasElement,
  ) {
    const coords = pointerCanvasCoords(clientX, clientY, el);
    if (!coords) return;
    const role = pickRole;
    if (sampleAt(coords, el, role, true) && role === 'current') {
      setPickRole('target');
    }
  }

  function swapColors() {
    setCurrent(target);
    setTarget(current);
    setCurrentPaint(targetPaint);
    setTargetPaint(currentPaint);
    setBasePaints(undefined);
    setBaseHex(undefined);
  }

  function resetCorrection() {
    setCurrent('#b83232');
    setTarget('#d46b26');
    setCurrentPaint(undefined);
    setTargetPaint(undefined);
    setDrops('5');
    setBrand('');
    setOwnedOnlyOverride(null);
    setHasCalculated(false);
    setLastResults(undefined);
    setSubmitted(null);
    setBasePaints(undefined);
    setBaseHex(undefined);
    setAppliedOrigin(undefined);
    photoGeneration.current += 1;
    setSampledSpots({});
    setHoverHex(null);
    setHoverPoint(null);
  }

  function buildMixerPaints(
    additions: readonly CorrectionAddition[],
  ): RecipePaint[] {
    if (!submitted) return [];
    const baseTotal =
      submitted.basePaints?.reduce((sum, paint) => sum + paint.drops, 0) ?? 0;
    let base: RecipePaint[];
    if (
      submitted.basePaints?.length &&
      submitted.baseHex &&
      submitted.current.toLowerCase() === submitted.baseHex.toLowerCase() &&
      baseTotal > 0
    ) {
      base = submitted.basePaints.map((paint) => ({
        ...paint,
        drops: Math.max(
          1,
          Math.round((paint.drops / baseTotal) * submitted.amount),
        ),
      }));
      const diff =
        submitted.amount - base.reduce((sum, paint) => sum + paint.drops, 0);
      if (diff !== 0 && base.length) {
        const largest = base.reduce(
          (best, paint, index) =>
            paint.drops > (base[best]?.drops ?? 0) ? index : best,
          0,
        );
        const entry = base[largest];
        if (entry) {
          base[largest] = { ...entry, drops: Math.max(1, entry.drops + diff) };
        }
      }
    } else if (
      submitted.currentPaint &&
      submitted.currentPaint.hex.toLowerCase() ===
        submitted.current.toLowerCase()
    ) {
      base = [{ ...submitted.currentPaint, drops: submitted.amount }];
    } else {
      base = [
        {
          name: `${t.correctorExtra.comparisonCurrent} (${submitted.current.toUpperCase()})`,
          brand: '',
          hex: submitted.current,
          drops: submitted.amount,
        },
      ];
    }
    return mergeRecipePaints(base, additions);
  }

  function openCorrectionInMixer(additions: readonly CorrectionAddition[]) {
    if (!submitted || stale || !onMix) return;
    onMix(buildMixerPaints(additions), {
      source: 'correction',
      currentHex: submitted.current,
      currentDrops: submitted.amount,
      targetHex: submitted.target,
      targetName:
        submitted.targetPaint &&
        submitted.targetPaint.hex.toLowerCase() ===
          submitted.target.toLowerCase()
          ? submitted.targetPaint.name
          : undefined,
    });
  }

  function openFreshInMixer(paintsToOpen: RecipePaint[]) {
    if (!submitted || stale || !onMix) return;
    onMix(paintsToOpen, {
      source: 'correction-fresh',
      targetHex: submitted.target,
      targetName:
        submitted.targetPaint &&
        submitted.targetPaint.hex.toLowerCase() ===
          submitted.target.toLowerCase()
          ? submitted.targetPaint.name
          : undefined,
    });
  }

  const bestAdjustment = displayResults?.adjustments[0];
  const highVolumeCorrection = Boolean(
    bestAdjustment &&
    submitted &&
    bestAdjustment.added >= Math.max(12, submitted.amount * 4),
  );
  const stillDistant = Boolean(
    bestAdjustment &&
    (bestAdjustment.distance > 12 || bestAdjustment.reachable === false),
  );
  const far = highVolumeCorrection || stillDistant;
  const hasResultsPanel = Boolean(
    displayResults ||
    calculating ||
    calculationFailed ||
    (ownedOnly && candidatePool.length === 0 && paints.length > 0),
  );

  return (
    <div
      className={
        hasResultsPanel
          ? 'correction-workbench-split'
          : 'correction-workbench-single'
      }
    >
      <section
        ref={sectionRef}
        className="tool-surface color-correction"
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
          }
        }}
        onDrop={(event) => {
          const file = [...event.dataTransfer.files].find(
            (item) =>
              item.type.startsWith('image/') ||
              /\.(heic|heif)$/i.test(item.name),
          );
          if (!file) return;
          event.preventDefault();
          void loadPhoto(file);
        }}
      >
        <div className="correction-head">
          <h2>{t.corrector.heading}</h2>
          <div className="correction-head-actions">
            <label className="tool-secondary tool-compact studio-file-btn correction-photo-btn">
              <ImagePlus size={15} aria-hidden="true" />
              <span>
                {photoReady
                  ? t.corrector.changePhoto
                  : t.corrector.pickFromPhoto}
              </span>
              <input
                type="file"
                className="sr-only"
                aria-label={t.corrector.photoLabel}
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void loadPhoto(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <label className="tool-secondary tool-compact studio-file-btn">
              <Camera size={15} aria-hidden="true" />
              <span>{t.imageExtractor.cameraBtn}</span>
              <input
                type="file"
                className="sr-only"
                aria-label={t.imageExtractor.cameraBtn}
                accept="image/*"
                capture="environment"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void loadPhoto(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            {photoReady && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                aria-expanded={photoOpen}
                onClick={() => setPhotoOpen((open) => !open)}
              >
                {photoOpen ? t.corrector.hidePhoto : t.corrector.showPhoto}
              </button>
            )}
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={resetCorrection}
            >
              <RotateCcw size={15} aria-hidden="true" />
              {t.common.reset}
            </button>
          </div>
        </div>

        {appliedOrigin && (
          <p role="status" className="muted">
            {formatMessage(t.corrector.originLabel, {
              origin: originLabel(appliedOrigin),
            })}
          </p>
        )}
        {catalog.loading && (
          <p role="status" className="muted">
            {t.corrector.catalogLoading}
          </p>
        )}
        {catalog.error && (
          <p role="alert" className="muted">
            {t.corrector.catalogError}{' '}
            {catalog.retry && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={catalog.retry}
              >
                {t.common.retry}
              </button>
            )}
          </p>
        )}
        {!catalog.loading && !catalog.error && catalog.rejectedCount > 0 && (
          <p role="status" className="muted">
            {formatMessage(t.corrector.catalogRejected, {
              count: catalog.rejectedCount,
            })}
          </p>
        )}
        <p className="sr-only" role="status" aria-live="polite">
          {announcement}
        </p>

        {photoReady && (
          <div className="correction-photo-box" hidden={!photoOpen}>
            <div className="correction-photo-bar">
              <div
                className="tool-modes"
                role="group"
                aria-label={t.corrector.pickRoleLabel}
              >
                <button
                  type="button"
                  aria-pressed={pickRole === 'current'}
                  onClick={() => setPickRole('current')}
                >
                  {t.corrector.pickCurrent}
                </button>
                <button
                  type="button"
                  aria-pressed={pickRole === 'target'}
                  onClick={() => setPickRole('target')}
                >
                  {t.corrector.pickTarget}
                </button>
              </div>
              {hoverHex ? (
                <div className="correction-hover-chip">
                  <span
                    className="correction-hover-dot"
                    style={{ background: hoverHex }}
                    aria-hidden="true"
                  />
                  <code>{hoverHex}</code>
                  {hoverMatch && (
                    <small>
                      {hoverMatch.paint.name} ({hoverMatch.paint.brand})
                    </small>
                  )}
                </div>
              ) : (
                <small className="muted">
                  {pickRole === 'current'
                    ? t.corrector.pickCurrentHint
                    : t.corrector.pickTargetHint}
                </small>
              )}
            </div>
            <div
              className="tool-modes"
              role="group"
              aria-label={t.imageExtractor.sampleModeLabel}
            >
              <button
                type="button"
                aria-pressed={sampleMode === 'area'}
                onClick={() => setSampleMode('area')}
              >
                {t.imageExtractor.sampleArea}
              </button>
              <button
                type="button"
                aria-pressed={sampleMode === 'point'}
                onClick={() => setSampleMode('point')}
              >
                {t.imageExtractor.samplePoint}
              </button>
            </div>
            <p id="correction-photo-instructions" className="muted">
              {t.corrector.canvasInstructions}
            </p>
            <div className="image-canvas-frame correction-photo-frame">
              <canvas
                ref={photoCanvas}
                tabIndex={photoReady ? 0 : -1}
                role="img"
                className="image-canvas"
                aria-label={t.corrector.canvasLabel}
                aria-describedby="correction-photo-instructions"
                onKeyDown={(event) => {
                  const el = event.currentTarget;
                  const spot = sampledSpots[pickRole];
                  const base = spot
                    ? {
                        x: Math.floor((spot.x / 100) * el.width),
                        y: Math.floor((spot.y / 100) * el.height),
                      }
                    : {
                        x: Math.floor(el.width / 2),
                        y: Math.floor(el.height / 2),
                      };
                  const step = event.shiftKey ? 10 : 1;
                  const moves: Record<string, { x: number; y: number }> = {
                    ArrowLeft: { x: base.x - step, y: base.y },
                    ArrowRight: { x: base.x + step, y: base.y },
                    ArrowUp: { x: base.x, y: base.y - step },
                    ArrowDown: { x: base.x, y: base.y + step },
                  };
                  const next = moves[event.key];
                  if (!next) return;
                  event.preventDefault();
                  sampleAt(
                    {
                      x: Math.max(0, Math.min(el.width - 1, next.x)),
                      y: Math.max(0, Math.min(el.height - 1, next.y)),
                    },
                    el,
                    pickRole,
                    true,
                    true,
                  );
                }}
                onPointerMove={(event) => {
                  const coords = pointerCanvasCoords(
                    event.clientX,
                    event.clientY,
                    event.currentTarget,
                  );
                  const ctx = event.currentTarget.getContext('2d');
                  if (!coords || !ctx) return;
                  if (event.buttons === 1) {
                    const hex = sampleAt(
                      coords,
                      event.currentTarget,
                      pickRole,
                      false,
                    );
                    setHoverHex(hex);
                  } else if (event.pointerType === 'mouse') {
                    const sampled = readCanvasSample(
                      ctx,
                      event.currentTarget,
                      coords.x,
                      coords.y,
                      sampleMode,
                    );
                    setHoverHex(sampled.hex);
                  } else {
                    return;
                  }
                  setHoverPoint({
                    x: coords.x,
                    y: coords.y,
                    width: event.currentTarget.width,
                    height: event.currentTarget.height,
                  });
                }}
                onPointerLeave={() => {
                  setHoverHex(null);
                  setHoverPoint(null);
                }}
                onPointerUp={(event) => {
                  if (event.pointerType !== 'mouse') {
                    setHoverHex(null);
                    setHoverPoint(null);
                  }
                }}
                onPointerCancel={() => {
                  setHoverHex(null);
                  setHoverPoint(null);
                }}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
                  if (event.pointerType === 'mouse') {
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }
                  samplePhoto(
                    event.clientX,
                    event.clientY,
                    event.currentTarget,
                  );
                }}
              />
              {sampledSpots.current && (
                <span
                  aria-hidden="true"
                  className="correction-spot is-current"
                  style={{
                    left: `${sampledSpots.current.x}%`,
                    top: `${sampledSpots.current.y}%`,
                  }}
                >
                  1
                </span>
              )}
              {sampledSpots.target && (
                <span
                  aria-hidden="true"
                  className="correction-spot is-target"
                  style={{
                    left: `${sampledSpots.target.x}%`,
                    top: `${sampledSpots.target.y}%`,
                  }}
                >
                  2
                </span>
              )}
              {hoverPoint && hoverHex && (
                <span
                  aria-hidden="true"
                  className={`image-floating-loupe${hoverPoint.y / Math.max(1, hoverPoint.height) < 0.22 ? ' is-below' : ''}`}
                  style={{
                    left: `${(100 * (hoverPoint.x + 0.5)) / Math.max(1, hoverPoint.width)}%`,
                    top: `${(100 * (hoverPoint.y + 0.5)) / Math.max(1, hoverPoint.height)}%`,
                  }}
                >
                  <span className="image-loupe-wrap">
                    <canvas
                      ref={loupeCanvas}
                      width={72}
                      height={72}
                      className="image-loupe-canvas"
                    />
                    <span className="image-loupe-reticle" />
                  </span>
                  <code>{hoverHex.toUpperCase()}</code>
                </span>
              )}
            </div>
          </div>
        )}

        <div className="color-pair correction-pair-cards">
          <div className="correction-step-card">
            <div className="correction-step-head">
              <span className="correction-step-label">
                {t.corrector.step1.replace(/^\d+\s*·\s*/, '')}
              </span>
            </div>
            <ColorField
              label={t.corrector.currentLabel}
              hex={current}
              onChange={(hex) => {
                setCurrent(hex);
                setCurrentPaint(undefined);
              }}
            />
            <label className="tool-secondary correction-panel-photo">
              <ImagePlus size={16} aria-hidden="true" />
              <span>{t.corrector.pickCurrentPhoto}</span>
              <input
                type="file"
                className="sr-only"
                aria-label={t.corrector.pickCurrentPhoto}
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  setPickRole('current');
                  if (file) void loadPhoto(file);
                  else if (photoReady) setPhotoOpen(true);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <CatalogPicker
              selected={
                currentPaint ?? {
                  name: t.corrector.catalogPlaceholder,
                  brand: '',
                  hex: current,
                }
              }
              fallbackDetails=""
              action={t.corrector.catalogAction}
              onSelect={(paint) => {
                setCurrent(paint.hex);
                setCurrentPaint(paint);
              }}
            />
          </div>

          <button
            type="button"
            className="arrow-badge correction-swap-btn"
            aria-label={t.corrector.swapLabel}
            title="Inverter cores"
            onClick={swapColors}
          >
            <ArrowLeftRight size={16} aria-hidden="true" />
          </button>

          <div className="correction-step-card">
            <div className="correction-step-head">
              <span className="correction-step-label">
                {t.corrector.step2.replace(/^\d+\s*·\s*/, '')}
              </span>
            </div>
            <ColorField
              label={t.corrector.targetLabel}
              hex={target}
              onChange={(hex) => {
                setTarget(hex);
                setTargetPaint(undefined);
              }}
            />
            <label className="tool-secondary correction-panel-photo">
              <ImagePlus size={16} aria-hidden="true" />
              <span>{t.corrector.pickTargetPhoto}</span>
              <input
                type="file"
                className="sr-only"
                aria-label={t.corrector.pickTargetPhoto}
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  setPickRole('target');
                  if (file) void loadPhoto(file);
                  else if (photoReady) setPhotoOpen(true);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <CatalogPicker
              selected={
                targetPaint ?? {
                  name: t.corrector.catalogPlaceholder,
                  brand: '',
                  hex: target,
                }
              }
              fallbackDetails=""
              action={t.corrector.catalogAction}
              onSelect={(paint) => {
                setTarget(paint.hex);
                setTargetPaint(paint);
              }}
            />
          </div>
        </div>

        <div className="tool-settings correction-bottom-bar">
          <div className="correction-drops-inline">
            <span>{t.corrector.dropsOwnedLabel}</span>
            <span
              className="correction-stepper"
              role="group"
              aria-label={t.corrector.dropsOwnedLabel}
            >
              <button
                type="button"
                aria-label="−"
                onClick={() =>
                  setDrops(String(Math.max(1, (Number(drops) || 1) - 1)))
                }
              >
                −
              </button>
              <input
                type="number"
                aria-label={t.corrector.dropsAriaLabel}
                min="1"
                max={maximum}
                value={drops}
                onChange={(event) => {
                  setDrops(event.target.value);
                }}
              />
              <button
                type="button"
                aria-label="+"
                onClick={() =>
                  setDrops(String(Math.min(maximum, (Number(drops) || 0) + 1)))
                }
              >
                +
              </button>
            </span>
          </div>
          <div
            ref={filterGroup}
            className="correction-filters"
            role="group"
            aria-label={t.corrector.filterLabel}
          >
            <FilterBar
              as="div"
              variant="inline"
              selects={[
                {
                  label: t.colorSearch.brandLabel,
                  value: brand,
                  emptyLabel: t.colorSearch.allBrands,
                  options: brands,
                  onChange: updateBrand,
                },
              ]}
              toggles={[
                {
                  label: t.colorSearch.onlyOwned,
                  checked: ownedOnly,
                  onChange: updateOwnedOnly,
                },
              ]}
              onReset={
                brand || ownedOnly
                  ? () => {
                      setBrand('');
                      setOwnedOnlyOverride(false);
                      filterGroup.current
                        ?.querySelector<HTMLSelectElement>('select')
                        ?.focus();
                    }
                  : undefined
              }
              resetLabel={t.common.clearFilter}
            />
          </div>
          <button
            className={`${displayResults ? 'tool-secondary' : 'tool-primary'} correction-calc-btn`}
            disabled={!candidatePool.length || !validAmount || calculating}
            onClick={() => {
              setSubmitted({
                current,
                target,
                amount,
                brand,
                ownedOnly,
                currentPaint,
                targetPaint,
                basePaints,
                baseHex,
                calculation: {
                  type: 'correction',
                  current,
                  target,
                  drops: amount,
                  paints: candidatePool,
                },
              });
              setHasCalculated(true);
            }}
          >
            <Pipette size={18} aria-hidden="true" /> {t.corrector.calcBtn}
          </button>
        </div>

        {ownedOnlyOverride === null && owned.size > 0 && (
          <small className="muted">{t.corrector.ownedDefaultHint}</small>
        )}
        <CatalogStatus status={status} retry={retry} />
      </section>

      {hasResultsPanel && (
        <div className="correction-results-col">
          {calculating && (
            <section className="tool-surface">
              <StudioLoader label={t.corrector.calculating} />
            </section>
          )}
          {calculationFailed && (
            <p className="studio-alert" role="alert">
              {t.correctorExtra.calcError}
            </p>
          )}
          {ownedOnly && candidatePool.length === 0 && paints.length > 0 && (
            <section className="tool-surface">
              <p role="status" className="muted">
                {t.correctorExtra.ownedEmptyHint}
              </p>
            </section>
          )}

          {displayResults && (
            <section className="tool-surface tool-results">
              <h2>
                {formatMessage(t.correctorExtra.forDropsHeader, {
                  amount: submitted?.amount ?? amount,
                  unit:
                    (submitted?.amount ?? amount) === 1
                      ? t.common.dropSingular
                      : t.common.dropsPlural,
                  name:
                    submitted?.currentPaint &&
                    submitted.currentPaint.hex.toLowerCase() ===
                      submitted.current.toLowerCase()
                      ? submitted.currentPaint.name
                      : (submitted?.current ?? current),
                })}
              </h2>
              {stale && (
                <div role="alert" className="tool-empty">
                  <strong>{t.correctorExtra.staleTitle}</strong>
                  <span>{t.correctorExtra.staleHint}</span>
                </div>
              )}
              <p className="sr-only" role="status" aria-live="polite">
                {bestAdjustment
                  ? `${confidenceLabel(confidenceKind(bestAdjustment.confidence, bestAdjustment.distance, bestAdjustment.reachable))} · ${formatMessage(t.correctorExtra.distanceLabel, { distance: bestAdjustment.distance.toFixed(1) })}`
                  : t.correctorExtra.noMatchHint}
              </p>
              {far && displayResults.adjustments.length > 0 && (
                <div className="tool-empty">
                  <strong>{t.correctorExtra.farTitle}</strong>
                  <span>{t.correctorExtra.farHint}</span>
                  <div className="inventory-scan-actions">
                    <button
                      type="button"
                      className="tool-primary tool-compact"
                      onClick={() => {
                        requestAnimationFrame(() =>
                          freshRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'nearest',
                          }),
                        );
                      }}
                    >
                      {t.correctorExtra.refazerBtn}
                    </button>
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() =>
                        adjustmentsRef.current?.scrollIntoView({
                          behavior: 'smooth',
                          block: 'nearest',
                        })
                      }
                    >
                      {t.correctorExtra.correctAnywayBtn}
                    </button>
                  </div>
                </div>
              )}
              {displayResults.adjustments.length === 0 ? (
                <p role="status">{t.correctorExtra.noMatchHint}</p>
              ) : (
                <p className="muted">
                  {formatMessage(t.correctorExtra.additionsPrompt, {
                    name:
                      submitted?.targetPaint &&
                      submitted.targetPaint.hex.toLowerCase() ===
                        submitted.target.toLowerCase()
                        ? submitted.targetPaint.name
                        : (submitted?.target ?? target),
                  })}
                </p>
              )}

              {displayResults.adjustments.length > 0 && (
                <ul
                  ref={(node) => {
                    adjustmentsRef.current = node;
                    resultsGridRef.current = node;
                  }}
                  className="correction-grid"
                >
                  {displayResults.adjustments.map((entry, index) => {
                    const kind = confidenceKind(
                      entry.confidence,
                      entry.distance,
                      entry.reachable,
                    );
                    return (
                      <li key={index} className="correction-card">
                        <ul className="correction-additions-list">
                          {entry.additions.map(
                            ({ paint, drops: addedDrops }, idx) => (
                              <li key={idx} className="correction-card-paint">
                                <span
                                  className="catalog-swatch"
                                  style={{ background: paint.hex }}
                                  aria-hidden="true"
                                />
                                <div className="correction-card-paint-text">
                                  <strong>{paint.name}</strong>
                                  <small className="correction-paint-meta">
                                    {formatPaintMeta(paint)}
                                  </small>
                                </div>
                                <strong className="correction-drop-badge">
                                  +{addedDrops}{' '}
                                  {addedDrops === 1
                                    ? t.common.dropSingular
                                    : t.common.dropsPlural}
                                </strong>
                              </li>
                            ),
                          )}
                        </ul>
                        <div className="correction-meta">
                          <span className="correction-confidence">
                            {confidenceLabel(kind)}
                          </span>
                          <span>
                            {formatMessage(t.correctorExtra.distanceLabel, {
                              distance: entry.distance.toFixed(1),
                            })}
                          </span>
                          <span>
                            {formatMessage(t.correctorExtra.directionLabel, {
                              direction: directionLabel(entry.errorDirection),
                            })}
                          </span>
                        </div>
                        <dl
                          className="studio-stat-grid"
                          aria-label={t.correctorExtra.summaryLabel}
                        >
                          <div>
                            <dt>
                              <Droplet size={15} aria-hidden="true" /> +{' '}
                              {t.correctorExtra.adjustmentLabel}
                            </dt>
                            <dd>
                              <strong>+{entry.added}</strong>{' '}
                              {entry.added === 1
                                ? t.common.dropSingular
                                : t.common.dropsPlural}
                            </dd>
                          </div>
                          <div>
                            <dt>
                              <Pipette size={15} aria-hidden="true" />{' '}
                              {formatMessage(t.correctorExtra.finalLabel, {
                                amount: submitted?.amount ?? amount,
                                added: entry.added,
                              })}
                            </dt>
                            <dd>
                              <strong>
                                {(submitted?.amount ?? amount) + entry.added}
                              </strong>{' '}
                              {t.common.dropsPlural}
                            </dd>
                          </div>
                        </dl>
                        <div className="correction-comparison">
                          {[
                            [
                              t.correctorExtra.comparisonCurrent,
                              submitted?.current ?? current,
                            ],
                            [t.correctorExtra.comparisonResult, entry.hex],
                            [
                              t.correctorExtra.comparisonTarget,
                              submitted?.target ?? target,
                            ],
                          ].map(([label, color]) => (
                            <span key={label}>
                              <span
                                style={{ background: color }}
                                aria-hidden="true"
                              />
                              {label}
                            </span>
                          ))}
                        </div>
                        {onMix && (
                          <button
                            type="button"
                            className={`${index === 0 ? 'tool-primary' : 'tool-secondary'} correction-open-mix`}
                            disabled={stale}
                            onClick={() =>
                              openCorrectionInMixer(entry.additions)
                            }
                          >
                            {t.corrector.openInMixer}{' '}
                            <ArrowUpRight size={15} aria-hidden="true" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {(highVolumeCorrection ||
                stillDistant ||
                displayResults.adjustments.length === 0) &&
                (displayResults.freshRecipes.length > 0 ||
                  displayResults.closestPaint) && (
                  <section
                    ref={freshRef}
                    className="correction-fresh"
                    aria-label={t.correctorExtra.cleanRecipesHeading}
                  >
                    <h3>{t.correctorExtra.cleanRecipesHeading}</h3>
                    <p className="muted">
                      {t.correctorExtra.cleanRecipesSubtitle}
                    </p>
                    <ul className="correction-grid">
                      {displayResults.closestPaint &&
                        displayResults.closestPaint.distance <= 9 && (
                          <li className="correction-card">
                            <ul className="correction-additions-list">
                              <li className="correction-card-paint">
                                <span
                                  className="catalog-swatch"
                                  style={{
                                    background:
                                      displayResults.closestPaint.paint.hex,
                                  }}
                                  aria-hidden="true"
                                />
                                <div className="correction-card-paint-text">
                                  <strong>
                                    {displayResults.closestPaint.paint.name}
                                  </strong>
                                  <small className="correction-paint-meta">
                                    {formatPaintMeta(
                                      displayResults.closestPaint.paint,
                                    )}
                                  </small>
                                </div>
                                <strong className="correction-drop-badge">
                                  {t.correctorExtra.readyPaintBadge}
                                </strong>
                              </li>
                            </ul>
                            <div className="correction-card-meta-row">
                              <small className="correction-total-hint">
                                {t.correctorExtra.readyPaintHint}
                              </small>
                              <span className="correction-confidence">
                                {confidenceLabel(
                                  confidenceKind(
                                    undefined,
                                    displayResults.closestPaint.distance,
                                    undefined,
                                  ),
                                )}{' '}
                                ·{' '}
                                {formatMessage(t.correctorExtra.distanceLabel, {
                                  distance:
                                    displayResults.closestPaint.distance.toFixed(
                                      1,
                                    ),
                                })}
                              </span>
                            </div>
                            {onMix && (
                              <button
                                type="button"
                                className="tool-secondary correction-open-mix"
                                disabled={stale}
                                onClick={() =>
                                  openFreshInMixer([
                                    {
                                      ...displayResults.closestPaint!.paint,
                                      drops: 1,
                                    },
                                  ])
                                }
                              >
                                {t.corrector.openInMixer}{' '}
                                <ArrowUpRight size={15} aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        )}
                      {displayResults.freshRecipes.map((recipe, index) => {
                        const total = recipe.ingredients.reduce(
                          (sum, item) => sum + item.drops,
                          0,
                        );
                        return (
                          <li key={index} className="correction-card">
                            <ul className="correction-additions-list">
                              {recipe.ingredients.map(
                                ({ paint, drops: d }, idx) => (
                                  <li
                                    key={idx}
                                    className="correction-card-paint"
                                  >
                                    <span
                                      className="catalog-swatch"
                                      style={{ background: paint.hex }}
                                      aria-hidden="true"
                                    />
                                    <div className="correction-card-paint-text">
                                      <strong>{paint.name}</strong>
                                      <small className="correction-paint-meta">
                                        {formatPaintMeta(paint)}
                                      </small>
                                    </div>
                                    <strong className="correction-drop-badge">
                                      {d}{' '}
                                      {d === 1
                                        ? t.common.dropSingular
                                        : t.common.dropsPlural}
                                    </strong>
                                  </li>
                                ),
                              )}
                            </ul>
                            <div className="correction-card-meta-row">
                              <small className="correction-total-hint">
                                {formatMessage(
                                  t.correctorExtra.cleanRecipeMeta,
                                  {
                                    total,
                                    unit:
                                      total === 1
                                        ? t.common.dropSingular
                                        : t.common.dropsPlural,
                                  },
                                )}
                              </small>
                              <span className="correction-confidence">
                                {confidenceLabel(
                                  confidenceKind(
                                    recipe.confidence,
                                    recipe.distance,
                                    recipe.reachable,
                                  ),
                                )}{' '}
                                ·{' '}
                                {formatMessage(t.correctorExtra.distanceLabel, {
                                  distance: recipe.distance.toFixed(1),
                                })}{' '}
                                ·{' '}
                                {formatMessage(
                                  t.correctorExtra.directionLabel,
                                  {
                                    direction: directionLabel(
                                      recipe.errorDirection,
                                    ),
                                  },
                                )}
                              </span>
                            </div>
                            {onMix && (
                              <button
                                type="button"
                                className="tool-secondary correction-open-mix"
                                disabled={stale}
                                onClick={() =>
                                  openFreshInMixer(
                                    recipe.ingredients.map(
                                      ({ paint, drops: d }) => ({
                                        ...paint,
                                        drops: d,
                                      }),
                                    ),
                                  )
                                }
                              >
                                {t.corrector.openInMixer}{' '}
                                <ArrowUpRight size={15} aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                )}

              <p className="muted">{t.correctorExtra.estimateNote}</p>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
