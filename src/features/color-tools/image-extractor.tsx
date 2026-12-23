import { useStudioNotice } from '../../ui/studio-notice';
import { useStaggerEntrance } from '../../ui/studio-motion';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import {
  Camera,
  Crop,
  ImagePlus,
  Maximize,
  RotateCcw,
  Scissors,
  Sparkles,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { isolateMiniatureSubject } from '../../infrastructure/local-background-removal';
import { loadSamplePhotoFile } from '../../infrastructure/file-io';
import {
  resolveOwnedPaints,
  useCustomPaints,
} from '../../infrastructure/use-owned-paints';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  dominantColorDetails,
  type DominantColor,
} from '../../domain/color/image-palette';
import {
  decodeImageBitmap,
  drawCanvasLoupe,
  ImageDecodeError,
  pointerCanvasCoords,
  readCanvasSample,
  type SampleMode,
} from './canvas-sample';
import type { CatalogPaint } from '../../domain/color/catalog';
import { matchPaints } from '../../domain/color/match';
import { formatMessage, localeCodeFor } from '../../domain/i18n';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import ReactCrop, { type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import './image-extractor.css';

export type ImageHandoffPayload = {
  id: number;
  dataUrl: string;
  fileName: string;
};

export type ImageExtractorProps = {
  paints?: readonly CatalogPaint[];
  owned?: ReadonlySet<string>;
  /**
   * Controlled target owned by the parent. When provided (including
   * null), the extractor never keeps a divergent internal target:
   * sampling, palette and marker all reflect this value.
   */
  target?: string | null;
  incomingImage?: ImageHandoffPayload;
  stageOnly?: boolean;
  catalogLoading?: boolean;
  catalogError?: boolean;
  rejectedCount?: number;
  onRetryCatalog?: () => void;
  /** Locked color (tap release, keyboard, palette, image load). */
  onPick: (hex: string) => void;
  /** Live color while dragging; null when there is no target. */
  onLivePick?: (hex: string | null) => void;
  /** Image has no visible color / selection was cleared. */
  onNoTarget?: () => void;
  onReadyChange?: (
    ready: boolean,
    getSnapshot: () => { dataUrl: string; fileName: string } | null,
  ) => void;
  /** @deprecated Results live in the parent; kept for compatibility. */
  onOpenInventory?: () => void;
  /** @deprecated Results live in the parent; kept for compatibility. */
  onMix?: (paints: RecipePaint[]) => void;
  /** @deprecated Results live in the parent; kept for compatibility. */
  onCorrectHex?: (hex: string) => void;
  onSearchColor?: () => void;
  onSendToAi?: () => void;
};

const zoomSteps = [1, 1.5, 2, 3, 4];

export function ImageExtractor({
  paints = [],
  owned,
  target,
  incomingImage,
  stageOnly = false,
  catalogLoading = false,
  catalogError = false,
  rejectedCount = 0,
  onRetryCatalog,
  onPick,
  onLivePick,
  onNoTarget,
  onReadyChange,
  onSearchColor,
  onSendToAi,
}: ImageExtractorProps) {
  const { t, prefs } = useStudioPreferences();
  const notify = useStudioNotice();
  const [palette, setPalette] = useState<DominantColor[]>([]);
  const generation = useRef(0);
  const consumedHandoffId = useRef<number | undefined>(undefined);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const cropTrigger = useRef<HTMLButtonElement>(null);
  const dragDepth = useRef(0);
  const lastSampledHex = useRef<string | null>(null);
  const hoverFrame = useRef<number | undefined>(undefined);
  const pendingHover = useRef<{
    clientX: number;
    clientY: number;
    el: HTMLCanvasElement;
    pointerType: string;
  } | null>(null);
  const [cropping, setCropping] = useState(false);
  const [region, setRegion] = useState<PercentCrop>();
  const [crop, setCrop] = useState<PercentCrop>({
    unit: '%',
    x: 10,
    y: 10,
    width: 80,
    height: 80,
  });
  const pointRef = useRef({ x: 0, y: 0, width: 1, height: 1, sampled: false });
  const [point, setPointState] = useState({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    sampled: false,
  });
  const setPoint = useCallback((next: typeof pointRef.current) => {
    pointRef.current = next;
    setPointState(next);
  }, []);
  const [hover, setHover] = useState<{
    x: number;
    y: number;
    hex: string;
    pointerType: string;
  } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [transparent, setTransparent] = useState(false);
  const [ready, setReady] = useState(false);
  const [isolating, setIsolating] = useState(false);
  const [internalPicked, setInternalPicked] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [sampleMode, setSampleMode] = useState<SampleMode>('area');
  const [zoomIndex, setZoomIndex] = useState(0);
  const zoom = zoomSteps[zoomIndex] ?? 1;
  const paletteGridRef = useRef<HTMLDivElement>(null);
  useStaggerEntrance(
    paletteGridRef,
    '.image-palette-card',
    palette.map((entry) => entry.hex).join(','),
  );

  const picked = target !== undefined ? target : internalPicked;
  const pickedMatch =
    picked && paints.length ? matchPaints(picked, paints, 1)[0] : undefined;
  const loupeX = hover?.x ?? point.x;
  const loupeY = hover?.y ?? point.y;
  const showLoupe = ready && !cropping && (hover !== null || dragging);

  const percentFormatter = useMemo(
    () =>
      new Intl.NumberFormat(localeCodeFor(prefs.language), {
        style: 'percent',
        maximumFractionDigits: 1,
      }),
    [prefs.language],
  );
  const formatShare = useCallback(
    (share: number) => percentFormatter.format(share),
    [percentFormatter],
  );

  const roleLabel = useCallback(
    (role: DominantColor['role']) => {
      switch (role) {
        case 'dominant':
          return t.imageExtractor.paletteRoleDominant;
        case 'likely-background':
          return t.imageExtractor.paletteRoleBackground;
        case 'secondary':
          return t.imageExtractor.paletteRoleSecondary;
        case 'accent':
          return t.imageExtractor.paletteRoleAccent;
        default:
          return t.imageExtractor.paletteRoleUnknown;
      }
    },
    [t],
  );

  useEffect(() => {
    const src = canvas.current;
    const dst = loupe.current;
    if (!showLoupe || !src || !dst) return;
    drawCanvasLoupe(dst, src, loupeX, loupeY);
  }, [showLoupe, loupeX, loupeY]);

  const custom = useCustomPaints();
  const ownedPaints = useMemo(
    () => (owned?.size ? resolveOwnedPaints(paints, owned, custom.paints) : []),
    [paints, owned, custom.paints],
  );

  // Palette matches only: the owned-mix calculation belongs to the
  // parent results column (single source), not duplicated here.
  const paletteMatches = useMemo(() => {
    if (!paints.length) return palette.map(() => undefined);
    return palette.map((entry) => {
      const ownedMatch = ownedPaints.length
        ? matchPaints(entry.hex, ownedPaints, 1)[0]
        : undefined;
      return {
        match: matchPaints(entry.hex, paints, 1)[0],
        ownedMatch:
          ownedMatch && ownedMatch.distance <= 8 ? ownedMatch : undefined,
      };
    });
  }, [palette, paints, ownedPaints]);

  useEffect(() => {
    onReadyChange?.(ready, () => {
      const c = canvas.current;
      if (!c || !ready) return null;
      try {
        return {
          dataUrl: c.toDataURL('image/png'),
          fileName: 'referencia-cores.png',
        };
      } catch {
        return null;
      }
    });
  }, [ready, onReadyChange]);

  const selectHex = useCallback(
    (hex: string, lock: boolean) => {
      lastSampledHex.current = hex;
      if (target === undefined) setInternalPicked(hex);
      onLivePick?.(hex);
      if (lock) {
        onPick(hex);
        setAnnouncement(
          formatMessage(t.imageExtractor.lockedColor, {
            hex: hex.toUpperCase(),
          }),
        );
      }
    },
    [target, onLivePick, onPick, t],
  );

  const clearTarget = useCallback(() => {
    lastSampledHex.current = null;
    if (target === undefined) setInternalPicked(null);
    onLivePick?.(null);
    onNoTarget?.();
    setAnnouncement(t.imageExtractor.noVisibleColor);
  }, [target, onLivePick, onNoTarget, t]);

  const decodeErrorMessage = useCallback(
    (error: unknown) => {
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
    },
    [t],
  );

  const load = useCallback(
    async (file: File) => {
      const request = ++generation.current;
      try {
        const bitmap = await decodeImageBitmap(file);
        if (request !== generation.current) {
          bitmap.close();
          return;
        }
        try {
          const c = canvas.current;
          if (!c || request !== generation.current) return;
          const scale = Math.min(
            1,
            1200 / Math.max(bitmap.width, bitmap.height),
          );
          c.width = Math.max(1, Math.round(bitmap.width * scale));
          c.height = Math.max(1, Math.round(bitmap.height * scale));
          setPoint({
            x: Math.floor(c.width / 2),
            y: Math.floor(c.height / 2),
            width: c.width,
            height: c.height,
            sampled: false,
          });
          setHover(null);
          setTransparent(false);
          setZoomIndex(0);
          const ctx = c.getContext('2d');
          if (!ctx) throw new Error('Canvas unavailable');
          ctx.clearRect(0, 0, c.width, c.height);
          ctx.drawImage(bitmap, 0, 0, c.width, c.height);
          const colors = dominantColorDetails(
            ctx.getImageData(0, 0, c.width, c.height).data,
          );
          setCropping(false);
          setRegion(undefined);
          setPalette(colors);
          setReady(true);
          // Transparent / colorless image: explicit no-target state,
          // never a fabricated gray recommendation.
          if (colors[0]) selectHex(colors[0].hex, true);
          else clearTarget();
        } finally {
          bitmap.close();
        }
      } catch (error) {
        if (request === generation.current) {
          notify(decodeErrorMessage(error), true);
        }
      }
    },
    [clearTarget, decodeErrorMessage, notify, selectHex, setPoint],
  );

  // Studio handoff: consume each payload id once, surface failures,
  // and let the generation token discard stale decodes.
  useEffect(() => {
    if (!incomingImage || consumedHandoffId.current === incomingImage.id) {
      return;
    }
    consumedHandoffId.current = incomingImage.id;
    let active = true;
    void fetch(incomingImage.dataUrl)
      .then((res) => {
        if (!res.ok) throw new Error('Handoff unavailable');
        return res.blob();
      })
      .then((blob) => {
        if (!active) return;
        const file = new File([blob], incomingImage.fileName || 'estudo.png', {
          type: blob.type || 'image/png',
        });
        void load(file);
      })
      .catch(() => {
        if (active) notify(t.imageExtractor.handoffError, true);
      });
    return () => {
      active = false;
    };
  }, [incomingImage, load, notify, t]);

  // Paste a reference from the clipboard while this stage is visible
  // and the person is not typing in a field.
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
        void load(file);
      }
    }
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, [load]);

  useEffect(
    () => () => {
      if (hoverFrame.current !== undefined) {
        cancelAnimationFrame(hoverFrame.current);
      }
    },
    [],
  );

  function closeCrop() {
    setCropping(false);
    requestAnimationFrame(() => cropTrigger.current?.focus());
  }

  function extractRegion(area?: PercentCrop) {
    const image = canvas.current;
    const context = image?.getContext('2d');
    if (!image || !context) return;
    const x = Math.min(
      image.width - 1,
      Math.floor((image.width * (area?.x ?? 0)) / 100),
    );
    const y = Math.min(
      image.height - 1,
      Math.floor((image.height * (area?.y ?? 0)) / 100),
    );
    const width = Math.min(
      image.width - x,
      Math.max(1, Math.round((image.width * (area?.width ?? 100)) / 100)),
    );
    const height = Math.min(
      image.height - y,
      Math.max(1, Math.round((image.height * (area?.height ?? 100)) / 100)),
    );
    const colors = dominantColorDetails(
      context.getImageData(x, y, width, height).data,
    );
    setPalette(colors);
    if (colors[0]) selectHex(colors[0].hex, true);
    else clearTarget();
    setPoint({ ...pointRef.current, sampled: false });
    setHover(null);
    setTransparent(false);
    setRegion(area);
    closeCrop();
  }

  function sample(
    x: number,
    y: number,
    lock: boolean,
    exact = false,
  ): string | null {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !ready) return null;
    const column = Math.max(0, Math.min(c.width - 1, x));
    const row = Math.max(0, Math.min(c.height - 1, y));
    setPoint({
      x: column,
      y: row,
      width: c.width,
      height: c.height,
      sampled: true,
    });
    const result = readCanvasSample(
      ctx,
      c,
      column,
      row,
      exact ? 'point' : sampleMode,
    );
    setTransparent(result.transparent);
    if (result.hex) selectHex(result.hex, lock);
    return result.hex;
  }

  // Hover preview is rAF-throttled and never scans the catalog.
  function previewPointer(
    clientX: number,
    clientY: number,
    el: HTMLCanvasElement,
    pointerType: string,
  ) {
    pendingHover.current = { clientX, clientY, el, pointerType };
    if (hoverFrame.current !== undefined) return;
    hoverFrame.current = requestAnimationFrame(() => {
      hoverFrame.current = undefined;
      const pending = pendingHover.current;
      pendingHover.current = null;
      if (!pending || !ready) return;
      const coords = pointerCanvasCoords(
        pending.clientX,
        pending.clientY,
        pending.el,
      );
      const ctx = pending.el.getContext('2d');
      if (!coords || !ctx) return;
      const result = readCanvasSample(
        ctx,
        pending.el,
        coords.x,
        coords.y,
        sampleMode,
      );
      setHover(
        result.hex
          ? {
              x: coords.x,
              y: coords.y,
              hex: result.hex,
              pointerType: pending.pointerType,
            }
          : null,
      );
    });
  }

  function resetExtractor() {
    generation.current += 1;
    setReady(false);
    setPalette([]);
    setCropping(false);
    setRegion(undefined);
    setHover(null);
    setTransparent(false);
    setZoomIndex(0);
    setPoint({ x: 0, y: 0, width: 1, height: 1, sampled: false });
    clearTarget();
  }

  async function isolateMiniature() {
    const c = canvas.current;
    if (!c || isolating || !ready) return;
    const request = generation.current;
    setIsolating(true);
    notify(t.imageExtractor.isolatePreparing);
    try {
      const isolatedFile = await isolateMiniatureSubject(
        c.toDataURL('image/png'),
        {
          onProgress: ({ phase, pct }) => {
            if (phase === 'downloading' && pct && pct % 25 === 0) {
              notify(
                formatMessage(t.imageExtractor.isolateDownloading, {
                  percent: pct,
                }),
              );
            }
          },
        },
      );
      if (request !== generation.current) {
        notify(t.imageExtractor.isolateStale);
        return;
      }
      await load(isolatedFile);
    } catch {
      if (request === generation.current) {
        notify(t.imageExtractor.isolateError, true);
      }
    } finally {
      setIsolating(false);
    }
  }

  const loupeBelow = point.height > 1 && loupeY / point.height < 0.22;

  return (
    <section
      ref={sectionRef}
      className={`${stageOnly ? 'image-stage' : 'tool-surface image-stage'}${ready ? ' is-ready' : ' is-empty'}${dragActive ? ' is-drop-active' : ''}`}
      onDragEnter={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        dragDepth.current += 1;
        setDragActive(true);
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (dragDepth.current === 0) setDragActive(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragActive(false);
        const file = [...event.dataTransfer.files].find(
          (item) =>
            item.type.startsWith('image/') || /\.(heic|heif)$/i.test(item.name),
        );
        if (file) void load(file);
        else notify(t.imageExtractor.errorDecode, true);
      }}
    >
      <div className="image-stage-bar">
        {!ready && <h2>{t.imageExtractor.referenceLabel}</h2>}
        <label
          className={
            ready ? 'image-upload is-loaded tool-compact' : 'image-upload'
          }
        >
          <span className="image-upload-badge" aria-hidden="true">
            <ImagePlus size={ready ? 15 : 22} />
          </span>
          <strong>
            {ready ? t.imageExtractor.changeImage : t.imageExtractor.pickImage}
          </strong>
          {!ready && (
            <small>
              {t.imageExtractor.fileHint} ·{' '}
              {t.imageExtractor.privacyBeforeUpload}
            </small>
          )}
          <input
            type="file"
            aria-label={t.imageExtractor.referenceLabel}
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void load(file);
              event.currentTarget.value = '';
            }}
          />
        </label>
        <label
          className={
            ready
              ? 'image-tool-btn image-camera-btn'
              : 'tool-secondary tool-compact image-camera-btn'
          }
          title={t.imageExtractor.cameraBtn}
        >
          <Camera size={15} aria-hidden="true" />
          <span className={ready ? 'sr-only' : undefined}>
            {t.imageExtractor.cameraBtn}
          </span>
          <input
            type="file"
            className="sr-only"
            aria-label={t.imageExtractor.cameraBtn}
            accept="image/*"
            capture="environment"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void load(file);
              event.currentTarget.value = '';
            }}
          />
        </label>
        {ready && (
          <div className="image-crop-actions">
            {cropping ? (
              <>
                <button
                  type="button"
                  className="tool-primary tool-compact"
                  disabled={!crop.width || !crop.height}
                  onClick={() => extractRegion(crop)}
                >
                  {t.imageExtractor.applyCropBtn}
                </button>
                <button
                  type="button"
                  className="image-tool-btn"
                  onClick={closeCrop}
                >
                  {t.imageExtractor.cancelCropBtn}
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  ref={cropTrigger}
                  className="image-tool-btn"
                  onClick={() => {
                    setHover(null);
                    setZoomIndex(0);
                    setCrop(
                      region ?? {
                        unit: '%',
                        x: 10,
                        y: 10,
                        width: 80,
                        height: 80,
                      },
                    );
                    setCropping(true);
                    requestAnimationFrame(() => {
                      canvas.current
                        ?.closest('.ReactCrop')
                        ?.querySelector<HTMLElement>(
                          `[aria-label="${t.imageExtractor.cropAreaLabel}"]`,
                        )
                        ?.focus();
                    });
                  }}
                >
                  <Crop size={15} aria-hidden="true" />{' '}
                  {t.imageExtractor.cropBtn}
                </button>
                {region && (
                  <button
                    type="button"
                    className="image-tool-btn"
                    onClick={() => extractRegion()}
                  >
                    {t.imageExtractor.wholeImageBtn}
                  </button>
                )}
                <button
                  type="button"
                  className="image-tool-btn image-reset-btn"
                  title={t.common.reset}
                  aria-label={t.common.reset}
                  onClick={resetExtractor}
                >
                  <RotateCcw size={15} aria-hidden="true" />
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {!ready && (
        <div className="image-empty-side">
          <span className="image-empty-icon" aria-hidden="true">
            <ImagePlus size={28} />
          </span>
          <h2>{t.imageExtractor.noTarget}</h2>
          <p className="muted">{t.imageExtractor.fileHint}</p>
        {!ready && (
          <button
            type="button"
            className="tool-secondary"
            onClick={() => {
              void loadSamplePhotoFile(
                '/artwork/home-hero-480.webp',
                'busto-orc-exemplo.webp',
              )
                .then(load)
                .catch(() => notify(t.imageExtractor.samplePhotoError, true));
            }}
          >
            <Sparkles size={14} aria-hidden="true" /> {t.common.trySamplePhoto}
          </button>
        )}
        </div>
      )}

      {dragActive && (
        <small className="muted image-drop-hint" role="status">
          {t.imageExtractor.dropActive}
        </small>
      )}
      {catalogLoading && (
        <p role="status" className="muted">
          {t.inventory.catalogLoading}
        </p>
      )}
      {catalogError && (
        <p role="alert" className="muted">
          {t.inventory.catalogError}{' '}
          {onRetryCatalog && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={onRetryCatalog}
            >
              {t.common.retry}
            </button>
          )}
        </p>
      )}
      {!catalogLoading && !catalogError && rejectedCount > 0 && (
        <p role="status" className="muted">
          {formatMessage(t.inventory.catalogRejected, {
            count: rejectedCount,
          })}
        </p>
      )}

      <div className="image-sampling" hidden={!ready}>
        <div className="image-zoom-viewport">
          <ReactCrop
            crop={cropping ? crop : undefined}
            disabled={!cropping}
            onChange={(_, percent) => setCrop(percent)}
            ariaLabels={{
              cropArea: t.imageExtractor.cropAreaLabel,
              nwDragHandle: t.imageExtractor.cropHandleNW,
              nDragHandle: t.imageExtractor.cropHandleN,
              neDragHandle: t.imageExtractor.cropHandleNE,
              eDragHandle: t.imageExtractor.cropHandleE,
              seDragHandle: t.imageExtractor.cropHandleSE,
              sDragHandle: t.imageExtractor.cropHandleS,
              swDragHandle: t.imageExtractor.cropHandleSW,
              wDragHandle: t.imageExtractor.cropHandleW,
            }}
          >
            <div
              className={`image-canvas-frame${zoom > 1 ? ' is-zoomed' : ''}`}
              style={zoom > 1 ? { width: `${zoom * 100}%` } : undefined}
            >
              <canvas
                ref={canvas}
                tabIndex={ready && !cropping ? 0 : -1}
                className="image-canvas"
                role="img"
                aria-label={t.imageExtractor.canvasLabel}
                aria-describedby="image-canvas-instructions"
                onKeyDown={(event) => {
                  if (cropping || !ready) return;
                  const step = event.shiftKey ? 10 : 1;
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    sample(
                      pointRef.current.x - step,
                      pointRef.current.y,
                      true,
                      true,
                    );
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    sample(
                      pointRef.current.x + step,
                      pointRef.current.y,
                      true,
                      true,
                    );
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    sample(
                      pointRef.current.x,
                      pointRef.current.y - step,
                      true,
                      true,
                    );
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    sample(
                      pointRef.current.x,
                      pointRef.current.y + step,
                      true,
                      true,
                    );
                  } else if (event.key === '+' || event.key === '=') {
                    event.preventDefault();
                    setZoomIndex((index) =>
                      Math.min(zoomSteps.length - 1, index + 1),
                    );
                  } else if (event.key === '-') {
                    event.preventDefault();
                    setZoomIndex((index) => Math.max(0, index - 1));
                  } else if (event.key === '0') {
                    event.preventDefault();
                    setZoomIndex(0);
                  }
                }}
                onPointerDown={(event) => {
                  if (cropping || event.button !== 0) return;
                  const coords = pointerCanvasCoords(
                    event.clientX,
                    event.clientY,
                    event.currentTarget,
                  );
                  if (!coords) return;
                  if (event.pointerType === 'mouse') {
                    event.currentTarget.setPointerCapture(event.pointerId);
                  }
                  setDragging(true);
                  const hex = sample(coords.x, coords.y, false);
                  if (hex) {
                    setHover({
                      x: coords.x,
                      y: coords.y,
                      hex,
                      pointerType: event.pointerType,
                    });
                  }
                }}
                onPointerMove={(event) => {
                  if (cropping) return;
                  if (event.buttons === 1) {
                    const coords = pointerCanvasCoords(
                      event.clientX,
                      event.clientY,
                      event.currentTarget,
                    );
                    if (!coords) return;
                    const hex = sample(coords.x, coords.y, false);
                    if (hex) {
                      setHover({
                        x: coords.x,
                        y: coords.y,
                        hex,
                        pointerType: event.pointerType,
                      });
                    }
                    return;
                  }
                  if (event.pointerType === 'mouse') {
                    previewPointer(
                      event.clientX,
                      event.clientY,
                      event.currentTarget,
                      event.pointerType,
                    );
                  }
                }}
                onPointerUp={(event) => {
                  if (cropping) return;
                  setDragging(false);
                  if (lastSampledHex.current) {
                    selectHex(lastSampledHex.current, true);
                  }
                  if (event.pointerType !== 'mouse') setHover(null);
                }}
                onPointerCancel={() => {
                  setDragging(false);
                  setHover(null);
                }}
                onPointerLeave={() => {
                  if (!dragging) setHover(null);
                }}
              />
              {point.sampled && !cropping && (
                <span
                  aria-hidden="true"
                  className="image-sample-marker"
                  style={{
                    left: `${(100 * (point.x + 0.5)) / point.width}%`,
                    top: `${(100 * (point.y + 0.5)) / point.height}%`,
                  }}
                />
              )}
              {hover && !cropping && (
                <span
                  aria-hidden="true"
                  className="image-hover-marker"
                  style={{
                    left: `${(100 * (hover.x + 0.5)) / Math.max(1, point.width)}%`,
                    top: `${(100 * (hover.y + 0.5)) / Math.max(1, point.height)}%`,
                  }}
                />
              )}
              {showLoupe && (
                <span
                  aria-hidden="true"
                  className={`image-floating-loupe${loupeBelow ? ' is-below' : ''}`}
                  style={{
                    left: `${(100 * (loupeX + 0.5)) / Math.max(1, point.width)}%`,
                    top: `${(100 * (loupeY + 0.5)) / Math.max(1, point.height)}%`,
                  }}
                >
                  <span className="image-loupe-wrap">
                    <canvas
                      ref={loupe}
                      width={72}
                      height={72}
                      className="image-loupe-canvas"
                    />
                    <span className="image-loupe-reticle" />
                  </span>
                  <code>{(hover?.hex ?? picked ?? '').toUpperCase()}</code>
                </span>
              )}
            </div>
          </ReactCrop>
        </div>
        <p id="image-canvas-instructions" className="sr-only">
          {t.imageExtractor.canvasInstructions}
        </p>
      </div>

      {ready && !cropping && (
        <div className="image-sample-controls">
          <div
            className="tool-modes image-sample-modes"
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
          <div
            className="image-zoom-controls"
            role="group"
            aria-label={t.imageExtractor.zoomLabel}
          >
            <button
              type="button"
              className="tool-secondary tool-compact"
              aria-label={t.imageExtractor.zoomOut}
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex((index) => Math.max(0, index - 1))}
            >
              <ZoomOut size={15} aria-hidden="true" />
            </button>
            <span aria-live="off">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className="tool-secondary tool-compact"
              aria-label={t.imageExtractor.zoomIn}
              disabled={zoomIndex >= zoomSteps.length - 1}
              onClick={() =>
                setZoomIndex((index) =>
                  Math.min(zoomSteps.length - 1, index + 1),
                )
              }
            >
              <ZoomIn size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="tool-secondary tool-compact"
              aria-label={t.imageExtractor.zoomReset}
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex(0)}
            >
              <Maximize size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {ready && (
        <div className="pg-panel image-selected-panel">
          <h2>{t.imageExtractor.selectedPointLabel}</h2>
          {picked ? (
            <>
              <div className="image-selected-swatches">
                <span>
                  <span
                    className="image-selected-swatch"
                    style={{ background: hover?.hex ?? picked }}
                    aria-hidden="true"
                  />
                  <small>{t.imageExtractor.referenceLabel}</small>
                  <code>{(hover?.hex ?? picked).toUpperCase()}</code>
                </span>
                {pickedMatch && (
                  <span>
                    <span
                      className="image-selected-swatch"
                      style={{ background: pickedMatch.paint.hex }}
                      aria-hidden="true"
                    />
                    <small>{pickedMatch.paint.name}</small>
                    <code>{pickedMatch.paint.hex.toUpperCase()}</code>
                  </span>
                )}
              </div>
              {onSearchColor && (
                <button
                  type="button"
                  className="tool-primary"
                  onClick={onSearchColor}
                >
                  {t.imageExtractor.searchThisColor}
                </button>
              )}
            </>
          ) : (
            <p className="muted">{t.imageExtractor.noTarget}</p>
          )}
        </div>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>

      {transparent && (
        <small role="status" className="muted">
          {t.imageExtractor.transparentPoint}
        </small>
      )}

      {ready && palette.length === 0 && (
        <p role="status" className="muted">
          {t.imageExtractor.noVisibleColor}
        </p>
      )}

      {ready && palette.length > 0 && (
        <div className="image-palette-section">
          <div className="studio-card-head">
            <h3>{t.imageExtractor.paletteTitle}</h3>
          </div>
          <div
            ref={paletteGridRef}
            className="image-palette-cards"
            role="group"
            aria-label={t.imageExtractor.paletteGroupLabel}
          >
            {palette.map((entry, index) => {
              const matchEntry = paletteMatches[index];
              const best = matchEntry?.ownedMatch ?? matchEntry?.match;
              const isOwnedClose = Boolean(matchEntry?.ownedMatch);
              const active =
                picked !== null &&
                picked.toLowerCase() === entry.hex.toLowerCase();
              const share = formatShare(entry.share);
              const role = roleLabel(entry.role);
              return (
                <button
                  type="button"
                  key={`${entry.hex}-${index}`}
                  className={`image-palette-card${isOwnedClose ? ' is-owned-hit' : ''}`}
                  aria-label={
                    best
                      ? formatMessage(t.imageExtractor.paletteCardMatchLabel, {
                          hex: entry.hex.toUpperCase(),
                          name: best.paint.name,
                          brand: best.paint.brand,
                          percent: share,
                          role,
                        })
                      : formatMessage(t.imageExtractor.paletteCardLabel, {
                          hex: entry.hex.toUpperCase(),
                          percent: share,
                          role,
                        })
                  }
                  aria-pressed={active}
                  onClick={() => selectHex(entry.hex, true)}
                >
                  <span
                    className="image-palette-swatch"
                    style={{ background: entry.hex }}
                    aria-hidden="true"
                  />
                  <code>{entry.hex.toUpperCase()}</code>
                  <span className="sr-only">
                    {best ? `${best.paint.name} · ${share} · ${role}` : `${share} · ${role}`}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="image-palette-actions">
            <button
              type="button"
              className="tool-secondary"
              disabled={isolating}
              onClick={() => void isolateMiniature()}
            >
              <Scissors size={14} aria-hidden="true" />{' '}
              {isolating
                ? t.imageExtractor.isolatingBtn
                : t.imageExtractor.isolateBtn}
            </button>
            {onSendToAi && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onSendToAi}
              >
                <Sparkles size={14} aria-hidden="true" />{' '}
                {t.imageExtractor.sendToAiBtn}
              </button>
            )}
          </div>
          <p className="muted">{t.imageExtractor.paletteHint}</p>
        </div>
      )}
    </section>
  );
}
