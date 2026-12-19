import { useStudioNotice } from '../../ui/studio-notice';
import { StudioLoader } from '../../ui/studio-loader';
import { useStaggerEntrance } from '../../ui/studio-motion';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import {
  ArrowRight,
  ArrowUpRight,
  ImagePlus,
  Pipette,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { isolateMiniatureSubject } from '../../infrastructure/local-background-removal';
import { loadSamplePhotoFile } from '../../infrastructure/file-io';
import { paintKey, setOwnedPaint } from '../../infrastructure/use-owned-paints';
import { usePaintCalculation } from './use-paint-calculation';
import type { MixSearchRequest } from './paint-calculation';
import { ColorField } from '../../ui/color-field';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dominantColors } from '../../domain/color/image-palette';
import {
  decodeImageBitmap,
  pointerCanvasCoords,
  readCanvasHex,
} from './canvas-sample';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import { closenessLabel, matchPaints } from '../../domain/color/match';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import ReactCrop, { type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import './image-extractor.css';

function closestDistinctPaints(
  hex: string,
  paints: readonly CatalogPaint[],
  limit = 3,
) {
  if (!paints.length) return [];
  const ranked = matchPaints(hex, paints, Math.max(limit * 4, 12));
  const seen = new Set<string>();
  const unique: typeof ranked = [];
  for (const item of ranked) {
    const key = `${item.paint.brand}:${item.paint.name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= limit) break;
  }
  return unique;
}

export type ImageHandoffPayload = {
  id: number;
  dataUrl: string;
  fileName: string;
};

export function ImageExtractor({
  paints = [],
  owned,
  incomingImage,
  stageOnly = false,
  onOpenInventory,
  onPick,
  onLivePick,
  onReadyChange,
  onMix,
  onCorrectHex,
  onSendToAi,
}: {
  paints?: readonly CatalogPaint[];
  owned?: ReadonlySet<string>;
  incomingImage?: ImageHandoffPayload;
  stageOnly?: boolean;
  onOpenInventory?: () => void;
  onPick: (hex: string) => void;
  onLivePick?: (hex: string) => void;
  onReadyChange?: (
    ready: boolean,
    getSnapshot: () => { dataUrl: string; fileName: string } | null,
  ) => void;
  onMix?: (paints: RecipePaint[]) => void;
  onCorrectHex?: (hex: string) => void;
  onSendToAi?: (image: { dataUrl: string; fileName: string }) => void;
}) {
  const { t } = useStudioPreferences();
  const notify = useStudioNotice();
  const failed = useRef(false);
  const [palette, setPalette] = useState<string[]>([]);
  const generation = useRef(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);
  const cropTrigger = useRef<HTMLButtonElement>(null);
  const [cropping, setCropping] = useState(false);
  const [region, setRegion] = useState<PercentCrop>();
  const [crop, setCrop] = useState<PercentCrop>({
    unit: '%',
    x: 10,
    y: 10,
    width: 80,
    height: 80,
  });
  const [point, setPoint] = useState({
    x: 0,
    y: 0,
    width: 1,
    height: 1,
    sampled: false,
  });
  const [hover, setHover] = useState<{
    x: number;
    y: number;
    hex: string;
  } | null>(null);
  const [transparent, setTransparent] = useState(false);
  const [ready, setReady] = useState(false);
  const [isolating, setIsolating] = useState(false);
  const [picked, setPicked] = useState('#808080');
  const paletteGridRef = useRef<HTMLDivElement>(null);
  useStaggerEntrance(paletteGridRef, '.image-palette-card', palette.join(','));

  const loupeX = hover?.x ?? point.x;
  const loupeY = hover?.y ?? point.y;

  useEffect(() => {
    const src = canvas.current;
    const dst = loupe.current;
    if (!ready || !src || !dst) return;
    const ctx = dst.getContext('2d');
    if (!ctx) return;
    const span = 13;
    const half = Math.floor(span / 2);
    ctx.clearRect(0, 0, dst.width, dst.height);
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#0b0b0c';
    ctx.fillRect(0, 0, dst.width, dst.height);
    const sx = Math.max(0, Math.min(src.width - 1, loupeX - half));
    const sy = Math.max(0, Math.min(src.height - 1, loupeY - half));
    const sw = Math.min(span, src.width - sx);
    const sh = Math.min(span, src.height - sy);
    const offsetX = sx - (loupeX - half);
    const offsetY = sy - (loupeY - half);
    const cell = dst.width / span;
    ctx.drawImage(
      src,
      sx,
      sy,
      sw,
      sh,
      offsetX * cell,
      offsetY * cell,
      sw * cell,
      sh * cell,
    );
  }, [ready, loupeX, loupeY]);

  const ownedPaints = useMemo(
    () => (owned?.size ? paints.filter((paint) => owned.has(paintKey(paint))) : []),
    [paints, owned],
  );

  const extractedMatches = useMemo(() => {
    if (!paints.length) return [];
    return palette.map((hex) => {
      const ownedMatch = ownedPaints.length
        ? matchPaints(hex, ownedPaints, 1)[0]
        : undefined;
      return {
        hex,
        match: matchPaints(hex, paints, 1)[0],
        ownedMatch:
          ownedMatch && ownedMatch.distance <= 8 ? ownedMatch : undefined,
      };
    });
  }, [palette, paints, ownedPaints]);

  useEffect(() => {
    onReadyChange?.(ready, () => {
      const c = canvas.current;
      if (!c || !ready) return null;
      return {
        dataUrl: c.toDataURL('image/png'),
        fileName: 'referencia-cores.png',
      };
    });
  }, [ready, onReadyChange]);

  function selectPickedHex(hex: string) {
    setPicked(hex);
    onLivePick?.(hex);
  }

  const ownedMatches = useMemo(() => {
    if (!ready || !ownedPaints.length) return [];
    return closestDistinctPaints(picked, ownedPaints, 2);
  }, [ready, picked, ownedPaints]);

  const ownedMixRequest = useMemo<MixSearchRequest | null>(() => {
    if (!ready || ownedPaints.length < 2) return null;
    return {
      type: 'mix',
      target: picked,
      paints: ownedPaints,
      selected: false,
      advanced: true,
    };
  }, [ready, picked, ownedPaints]);

  const { results: ownedRecipes = [], loading: ownedMixing } =
    usePaintCalculation(ownedMixRequest);

  const pickedMatches = useMemo(() => {
    if (!ready) return [];
    return closestDistinctPaints(picked, paints, 3);
  }, [ready, picked, paints]);

  const hoverMatch = useMemo(() => {
    if (!hover || !paints.length) return undefined;
    return matchPaints(hover.hex, paints, 1)[0];
  }, [hover, paints]);

  useEffect(() => {
    if (!incomingImage) return;
    let active = true;
    void fetch(incomingImage.dataUrl)
      .then((res) => res.blob())
      .then((blob) => {
        if (!active) return;
        const file = new File([blob], incomingImage.fileName || 'estudo.png', {
          type: blob.type || 'image/png',
        });
        void load(file);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingImage?.id]);

  function closeCrop() {
    setCropping(false);
    requestAnimationFrame(() => cropTrigger.current?.focus());
  }

  async function load(file: File) {
    const request = ++generation.current;
    if (failed.current) {
      notify('');
      failed.current = false;
    }
    try {
      const bitmap = await decodeImageBitmap(file);
      if (request !== generation.current) {
        bitmap.close();
        return;
      }
      try {
        const c = canvas.current;
        if (!c || request !== generation.current) return;
        const scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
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
        const ctx = c.getContext('2d');
        if (!ctx) throw new Error('Canvas indisponível');
        ctx.drawImage(bitmap, 0, 0, c.width, c.height);
        const colors = dominantColors(
          ctx.getImageData(0, 0, c.width, c.height).data,
        );
        setCropping(false);
        setRegion(undefined);
        setPalette(colors);
        selectPickedHex(colors[0] ?? '#808080');
        setReady(true);
      } finally {
        bitmap.close();
      }
    } catch (error) {
      if (request === generation.current) {
        failed.current = true;
        const detail =
          error instanceof Error && error.message.includes('24 megapixels')
            ? error.message
            : 'Não foi possível abrir a imagem. Use PNG, JPEG ou WebP de até 20 MB.';
        notify(detail, true);
      }
    }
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
    const colors = dominantColors(
      context.getImageData(x, y, width, height).data,
    );
    setPalette(colors);
    selectPickedHex(colors[0] ?? '#808080');
    setPoint((current) => ({ ...current, sampled: false }));
    setHover(null);
    setTransparent(false);
    setRegion(area);
    closeCrop();
  }

  function sample(x: number, y: number) {
    const c = canvas.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx || !ready) return;
    const column = Math.max(0, Math.min(c.width - 1, x));
    const row = Math.max(0, Math.min(c.height - 1, y));
    setPoint({
      x: column,
      y: row,
      width: c.width,
      height: c.height,
      sampled: true,
    });
    const res = readCanvasHex(ctx, c, column, row, false);
    setTransparent(res.transparent);
    if (res.hex) selectPickedHex(res.hex);
  }

  function previewPointer(
    clientX: number,
    clientY: number,
    el: HTMLCanvasElement,
  ) {
    const coords = pointerCanvasCoords(clientX, clientY, el);
    const ctx = el.getContext('2d');
    if (!coords || !ctx || !ready) return;
    const res = readCanvasHex(ctx, el, coords.x, coords.y, false);
    if (!res.hex) {
      setHover(null);
      return;
    }
    setHover({ x: coords.x, y: coords.y, hex: res.hex });
  }

  function resetExtractor() {
    ++generation.current;
    setReady(false);
    setPalette([]);
    setPicked('#808080');
    setCropping(false);
    setRegion(undefined);
    setHover(null);
    setTransparent(false);
    setPoint({ x: 0, y: 0, width: 1, height: 1, sampled: false });
  }

  async function isolateMiniature() {
    const c = canvas.current;
    if (!c || isolating || !ready) return;
    setIsolating(true);
    notify('Preparando recorte local (~40 MB na 1ª vez)…');
    try {
      const isolatedFile = await isolateMiniatureSubject(
        c.toDataURL('image/png'),
        {
          onProgress: ({ phase, pct }) => {
            if (phase === 'downloading' && pct && pct % 25 === 0) {
              notify(`Baixando modelo local (~40 MB)… ${pct}%`);
            }
          },
        },
      );
      await load(isolatedFile);
    } catch {
      notify(t.imageExtractor.isolateError, true);
    } finally {
      setIsolating(false);
    }
  }

  return (
    <div
      className={
        stageOnly
          ? 'image-stage-embedded'
          : ready
            ? 'image-workbench-split'
            : 'tool-surface image-empty-workbench'
      }
    >
      <section
        className={
          stageOnly
            ? 'image-stage'
            : ready
              ? 'tool-surface image-stage'
              : 'image-empty-stage'
        }
      >
        <div className="image-stage-bar">
          <label
            className={
              ready ? 'image-upload is-loaded tool-compact' : 'image-upload'
            }
          >
            <span className="image-upload-badge" aria-hidden="true">
              <ImagePlus size={ready ? 15 : 22} />
            </span>
            <strong>
              {ready
                ? t.imageExtractor.changeImage
                : t.imageExtractor.pickImage}
            </strong>
            {!ready && (
              <small>
                {t.imageExtractor.fileHint} · {t.imageExtractor.privacyBeforeUpload}
              </small>
            )}
            <input
              type="file"
              aria-label="Imagem de referência"
              accept="image/png,image/jpeg,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void load(file);
                event.currentTarget.value = '';
              }}
            />
          </label>
          {!ready && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={() => {
                void loadSamplePhotoFile(
                  '/artwork/home-hero-480.webp',
                  'busto-orc-exemplo.webp',
                )
                  .then(load)
                  .catch(() => notify(t.imageExtractor.samplePhotoError, true));
              }}
            >
              <Sparkles size={14} aria-hidden="true" />{' '}
              {t.common.trySamplePhoto}
            </button>
          )}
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
                    className="tool-secondary tool-compact"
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
                    className="tool-secondary tool-compact"
                    onClick={() => {
                      setHover(null);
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
                            '[aria-label="Área da imagem para recorte"]',
                          )
                          ?.focus();
                      });
                    }}
                  >
                    {t.imageExtractor.cropBtn}
                  </button>
                  {region && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => extractRegion()}
                    >
                      {t.imageExtractor.wholeImageBtn}
                    </button>
                  )}
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    disabled={isolating}
                    onClick={() => void isolateMiniature()}
                  >
                    <Scissors size={14} aria-hidden="true" />{' '}
                    {isolating
                      ? t.imageExtractor.isolatingBtn
                      : t.imageExtractor.isolateBtn}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact image-reset-btn"
                    onClick={resetExtractor}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> {t.common.reset}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="image-sampling" hidden={!ready}>
          <ReactCrop
            crop={cropping ? crop : undefined}
            disabled={!cropping}
            onChange={(_, percent) => setCrop(percent)}
            ariaLabels={{
              cropArea: 'Área da imagem para recorte',
              nwDragHandle: 'Canto superior esquerdo',
              nDragHandle: 'Borda superior',
              neDragHandle: 'Canto superior direito',
              eDragHandle: 'Borda direita',
              seDragHandle: 'Canto inferior direito',
              sDragHandle: 'Borda inferior',
              swDragHandle: 'Canto inferior esquerdo',
              wDragHandle: 'Borda esquerda',
            }}
          >
            <div className="image-canvas-frame">
              <canvas
                ref={canvas}
                tabIndex={ready && !cropping ? 0 : -1}
                className="image-canvas"
                aria-label="Imagem para selecionar uma cor"
                onKeyDown={(event) => {
                  if (cropping || !ready) return;
                  const step = event.shiftKey ? 10 : 1;
                  if (event.key === 'ArrowLeft') {
                    event.preventDefault();
                    sample(point.x - step, point.y);
                  } else if (event.key === 'ArrowRight') {
                    event.preventDefault();
                    sample(point.x + step, point.y);
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    sample(point.x, point.y - step);
                  } else if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    sample(point.x, point.y + step);
                  }
                }}
                onPointerDown={(event) => {
                  if (cropping || event.button !== 0) return;
                  event.currentTarget.setPointerCapture(event.pointerId);
                  const coords = pointerCanvasCoords(
                    event.clientX,
                    event.clientY,
                    event.currentTarget,
                  );
                  if (!coords) return;
                  setHover(null);
                  sample(coords.x, coords.y);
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
                    setHover(null);
                    sample(coords.x, coords.y);
                    return;
                  }
                  previewPointer(
                    event.clientX,
                    event.clientY,
                    event.currentTarget,
                  );
                }}
                onPointerLeave={() => setHover(null)}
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
            </div>
          </ReactCrop>
        </div>

        {ready && (
          <div className="image-live-strip" aria-live="off">
            <div className="image-loupe-wrap" title="Ampliação em pixels reais">
              <canvas
                ref={loupe}
                width={65}
                height={65}
                className="image-loupe-canvas"
                aria-hidden="true"
              />
              <span className="image-loupe-reticle" aria-hidden="true" />
            </div>
            {hover ? (
              <div className="image-live-readout">
                <span
                  className="image-live-swatch"
                  style={{ background: hover.hex }}
                  aria-hidden="true"
                />
                <div>
                  <strong>
                    Sob o cursor · <code>{hover.hex}</code>
                  </strong>
                  <small
                    title={
                      hoverMatch
                        ? `${hoverMatch.paint.name} (${hoverMatch.paint.brand})`
                        : undefined
                    }
                  >
                    {hoverMatch
                      ? `${hoverMatch.paint.name} (${hoverMatch.paint.brand}) · Clique para travar`
                      : 'Clique para travar esta cor'}
                  </small>
                </div>
              </div>
            ) : (
              <div className="image-live-hint">
                <strong>Passe o mouse ou clique na foto</strong>
              </div>
            )}
          </div>
        )}

        {transparent && (
          <small role="status" className="muted">
            Ponto transparente. A cor selecionada foi mantida.
          </small>
        )}

        {ready && palette.length > 0 && (
          <div className="image-palette-section">
            <div className="studio-card-head">
              <h3>{t.imageExtractor.paletteTitle}</h3>
              <span className="studio-tag-pill is-neutral">
                {palette.length} {palette.length === 1 ? 'cor' : 'cores'}
              </span>
            </div>
            <div
              ref={paletteGridRef}
              className="image-palette-cards"
              role="group"
              aria-label="Cores da imagem"
            >
              {palette.map((hex, index) => {
                const entry = extractedMatches[index];
                const best = entry?.ownedMatch ?? entry?.match;
                const isOwnedClose = Boolean(entry?.ownedMatch);
                const active = picked.toLowerCase() === hex.toLowerCase();
                return (
                  <button
                    type="button"
                    key={hex}
                    className={`image-palette-card${isOwnedClose ? ' is-owned-hit' : ''}`}
                    aria-label={
                      best
                        ? `${hex} · ${best.paint.name}, ${best.paint.brand}`
                        : hex
                    }
                    aria-pressed={active}
                    onClick={() => selectPickedHex(hex)}
                  >
                    <span className="image-card-chips" aria-hidden="true">
                      <span style={{ background: hex }} />
                      {best && <span style={{ background: best.paint.hex }} />}
                    </span>
                    <span className="image-card-info">
                      <strong title={best ? best.paint.name : hex}>
                        {best ? best.paint.name : hex}
                      </strong>
                      <small
                        title={
                          best ? formatPaintMeta(best.paint) : 'Sem catálogo'
                        }
                      >
                        {isOwnedClose
                          ? `${t.imageExtractor.inStockBadge} · ${best!.paint.brand}`
                          : best
                            ? formatPaintMeta(best.paint)
                            : 'Sem catálogo'}
                      </small>
                    </span>
                    <code className="image-card-hex">{hex}</code>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {ready && !stageOnly && (
        <aside className="tool-surface tool-settings image-sidebar">
          {!palette.length && (
            <p role="status">Nenhuma cor visível na seleção.</p>
          )}

          <div className="image-selected-card">
            <ColorField
              label="Cor selecionada"
              hex={picked}
              onChange={setPicked}
            />
            <div className="image-selected-actions">
              <button
                className="tool-primary image-search-btn"
                onClick={() => onPick(picked)}
              >
                {t.imageExtractor.searchThisColor}{' '}
                <ArrowRight size={18} aria-hidden="true" />
              </button>
              {onCorrectHex && (
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  onClick={() => onCorrectHex(picked)}
                >
                  <Pipette size={15} aria-hidden="true" />{' '}
                  {t.imageExtractor.correctThisColor}
                </button>
              )}
              {onSendToAi && (
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  onClick={() => {
                    const c = canvas.current;
                    if (!c) return;
                    onSendToAi({
                      dataUrl: c.toDataURL('image/png'),
                      fileName: 'referencia-cores.png',
                    });
                  }}
                >
                  <Sparkles size={15} aria-hidden="true" />{' '}
                  {t.imageExtractor.sendToAiBtn}
                </button>
              )}
            </div>
          </div>

          {onOpenInventory && ownedPaints.length === 0 && (
            <div className="image-owned-prompt">
              <h3>{t.imageExtractor.ownedSectionTitle}</h3>
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={onOpenInventory}
              >
                <SlidersHorizontal size={14} aria-hidden="true" />{' '}
                {t.imageExtractor.listOwnedBtn}
              </button>
            </div>
          )}

          {ownedPaints.length > 0 && (
            <div className="image-picked-matches image-owned-section">
              <div className="studio-card-head">
                <h3>{t.imageExtractor.ownedSectionTitle}</h3>
                <span className="studio-tag-pill is-sky">
                  {ownedPaints.length}{' '}
                  {ownedPaints.length === 1
                    ? t.common.paintSingular
                    : t.common.paintsPlural}
                </span>
              </div>
              <ul className="image-match-list">
                {ownedMatches.map(({ paint, distance }) => (
                  <li key={`owned-${paint.brand}-${paint.code}-${paint.name}`}>
                    <div className="image-match-swatches" aria-hidden="true">
                      <span
                        style={{ background: picked }}
                        title="Cor na foto"
                      />
                      <span
                        style={{ background: paint.hex }}
                        title="Cor da tinta"
                      />
                    </div>
                    <div className="image-match-meta">
                      <strong title={paint.name}>{paint.name}</strong>
                      <small title={formatPaintMeta(paint)}>
                        {formatPaintMeta(paint)}
                      </small>
                      <small className="image-match-badge">
                        {closenessLabel(distance, true)} ·{' '}
                        {t.imageExtractor.inStockBadge}
                      </small>
                    </div>
                    {onMix && (
                      <button
                        type="button"
                        className="tool-secondary image-match-btn"
                        onClick={() => onMix([{ ...paint, drops: 1 }])}
                      >
                        {t.imageExtractor.openMixBtn}{' '}
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>

              {ownedPaints.length === 1 ? (
                <p className="muted image-owned-note">
                  {t.imageExtractor.ownedMixNeedTwo}
                </p>
              ) : (
                <div className="image-owned-recipe-box">
                  <h4>{t.imageExtractor.ownedMixTitle}</h4>
                  {ownedMixing && (
                    <StudioLoader
                      label={t.imageExtractor.ownedMixCalculating}
                    />
                  )}
                  {!ownedMixing && ownedRecipes[0] && (
                    <div className="image-owned-recipe">
                      <div className="image-match-swatches" aria-hidden="true">
                        <span style={{ background: picked }} />
                        <span style={{ background: ownedRecipes[0].hex }} />
                      </div>
                      <div className="image-owned-recipe-meta">
                        <small className="image-match-badge">
                          {closenessLabel(ownedRecipes[0].distance, true)} ·{' '}
                          {ownedRecipes[0].hex}
                        </small>
                        <ul>
                          {ownedRecipes[0].ingredients.map(
                            ({ paint, drops }, idx) => (
                              <li key={`${paint.brand}-${paint.name}-${idx}`}>
                                <strong>
                                  {drops}{' '}
                                  {drops === 1
                                    ? t.common.dropSingular
                                    : t.common.dropsPlural}
                                </strong>{' '}
                                · {paint.brand} {paint.name}
                              </li>
                            ),
                          )}
                        </ul>
                      </div>
                      {onMix && (
                        <button
                          type="button"
                          className="tool-primary tool-compact"
                          onClick={() =>
                            onMix(
                              ownedRecipes[0]!.ingredients.map(
                                ({ paint, drops }) => ({
                                  ...paint,
                                  drops,
                                }),
                              ),
                            )
                          }
                        >
                          {t.imageExtractor.openMixBtn}{' '}
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                  {!ownedMixing && !ownedRecipes.length && (
                    <p className="muted image-owned-note">
                      {t.imageExtractor.ownedMixNone}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {pickedMatches.length > 0 && (
            <div className="image-picked-matches">
              <div className="studio-card-head">
                <h3>{t.imageExtractor.closestTitle}</h3>
                <span className="studio-tag-pill">
                  {closenessLabel(pickedMatches[0]!.distance, true)}
                </span>
              </div>
              <ul className="image-match-list">
                {pickedMatches.map(({ paint, distance }) => {
                  const key = paintKey(paint);
                  const isOwned = owned?.has(key) ?? false;
                  return (
                    <li key={`${paint.brand}-${paint.code}-${paint.name}`}>
                      <div className="image-match-swatches" aria-hidden="true">
                        <span
                          style={{ background: picked }}
                          title="Cor na foto"
                        />
                        <span
                          style={{ background: paint.hex }}
                          title="Cor da tinta"
                        />
                      </div>
                      <div className="image-match-meta">
                        <strong title={paint.name}>{paint.name}</strong>
                        <small title={formatPaintMeta(paint)}>
                          {formatPaintMeta(paint)}
                        </small>
                        <small className="image-match-badge">
                          {closenessLabel(distance, true)} · {paint.hex}
                        </small>
                      </div>
                      <div className="image-match-actions">
                        <button
                          type="button"
                          className={`paint-square-action${isOwned ? ' is-wanted' : ''}`}
                          aria-pressed={isOwned}
                          title={`${t.colorSearch.markOwned}: ${paint.name}`}
                          aria-label={`${t.colorSearch.markOwned}: ${paint.name}`}
                          onClick={() => setOwnedPaint(paint, !isOwned)}
                        >
                          {t.colorSearch.markOwned}
                        </button>
                        {onMix && (
                          <button
                            type="button"
                            className="tool-secondary image-match-btn"
                            onClick={() => onMix([{ ...paint, drops: 1 }])}
                          >
                            {t.imageExtractor.openMixBtn}{' '}
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
