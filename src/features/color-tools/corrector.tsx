import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Droplet,
  ImagePlus,
  Pipette,
  RotateCcw,
} from 'lucide-react';
import { useCatalog } from '../../infrastructure/use-catalog';
import { paintKey, useOwnedPaints } from '../../infrastructure/use-owned-paints';
import {
  closenessLabel,
  colorDistance,
  matchPaints,
} from '../../domain/color/match';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import type { MixOriginNote, RecipePaint } from '../../domain/color/saved-recipe';
import type { CorrectionAddition } from '../../domain/color/correct';
import { usePaintCalculation } from './use-paint-calculation';
import type { CorrectionRequest } from './paint-calculation';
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
  pointerCanvasCoords,
  readCanvasHex,
} from './canvas-sample';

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

export function Corrector({
  request,
  onMix,
}: {
  request?: {
    hex: string;
    targetHex?: string;
    drops?: number;
    paints?: RecipePaint[];
  };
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
  const [ownedOnly, setOwnedOnly] = useState(false);
  const owned = useOwnedPaints();
  const filterGroup = useRef<HTMLDivElement>(null);
  const resultsGridRef = useRef<HTMLUListElement>(null);
  const { paints, status, brands, retry } = useCatalog();
  const [hasCalculated, setHasCalculated] = useState(false);
  const amount = Number(drops);
  const maximum = Math.max(10000, request?.drops ?? 0);
  const validAmount =
    Number.isInteger(amount) && amount >= 1 && amount <= maximum;
  const candidatePool = useMemo(
    () =>
      paints.filter(
        (paint) =>
          (!brand || paint.brand === brand) &&
          (!ownedOnly || owned.has(paintKey(paint))),
      ),
    [paints, brand, ownedOnly, owned],
  );
  const calculation = useMemo<CorrectionRequest | null>(() => {
    if (!hasCalculated || !candidatePool.length || !validAmount) return null;
    return {
      type: 'correction',
      current,
      target,
      drops: amount,
      paints: candidatePool,
    };
  }, [hasCalculated, candidatePool, validAmount, current, target, amount]);
  const {
    results,
    loading: calculating,
    failed: calculationFailed,
  } = usePaintCalculation(calculation);
  const [lastResults, setLastResults] = useState<typeof results>(undefined);
  if (results && results !== lastResults) {
    setLastResults(results);
  }
  const displayResults = results ?? (hasCalculated ? lastResults : undefined);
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
    if (request) {
      if (request.targetHex) {
        setTarget(request.targetHex);
        setTargetPaint(undefined);
      }
      if (request.drops !== undefined) {
        setCurrent(request.hex);
        setCurrentPaint(undefined);
        setDrops(String(request.drops));
      }
      setHasCalculated(false);
      setLastResults(undefined);
    }
  }

  const hoverMatch = useMemo(() => {
    if (!hoverHex || !paints.length) return undefined;
    return matchPaints(hoverHex, paints, 1)[0];
  }, [hoverHex, paints]);

  function updateBrand(next: string) {
    setBrand(next);
  }

  function updateOwnedOnly(next: boolean) {
    setOwnedOnly(next);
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
          const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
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
        notify(
          error instanceof Error && error.message.includes('24 megapixels')
            ? error.message
            : 'Não foi possível abrir a foto. Use PNG, JPEG ou WebP de até 20 MB.',
          true,
        );
      }
    }
  }

  function samplePhoto(clientX: number, clientY: number, el: HTMLCanvasElement) {
    const coords = pointerCanvasCoords(clientX, clientY, el);
    const ctx = el.getContext('2d');
    if (!coords || !ctx) return;
    const { hex } = readCanvasHex(ctx, el, coords.x, coords.y, true);
    if (!hex) return;
    const xPct = (100 * (coords.x + 0.5)) / el.width;
    const yPct = (100 * (coords.y + 0.5)) / el.height;
    if (pickRole === 'current') {
      setCurrent(hex);
      setCurrentPaint(undefined);
      setSampledSpots((prev) => ({ ...prev, current: { x: xPct, y: yPct } }));
      setPickRole('target');
    } else {
      setTarget(hex);
      setTargetPaint(undefined);
      setSampledSpots((prev) => ({ ...prev, target: { x: xPct, y: yPct } }));
    }
  }

  function swapColors() {
    setCurrent(target);
    setTarget(current);
    setCurrentPaint(targetPaint);
    setTargetPaint(currentPaint);
  }

  function resetCorrection() {
    setCurrent('#b83232');
    setTarget('#d46b26');
    setCurrentPaint(undefined);
    setTargetPaint(undefined);
    setDrops('5');
    setBrand('');
    setOwnedOnly(false);
    setHasCalculated(false);
    setLastResults(undefined);
    setSampledSpots({});
    setHoverHex(null);
  }

  function buildMixerPaints(
    additions: readonly CorrectionAddition[],
  ): RecipePaint[] {
    const base: RecipePaint[] = request?.paints?.length
      ? request.paints
      : currentPaint
        ? [{ ...currentPaint, drops: amount }]
        : [
            {
              name: `Cor atual (${current})`,
              brand: 'Paleta',
              hex: current,
              drops: amount,
            },
          ];
    return mergeRecipePaints(base, additions);
  }

  const bestAdjustment = displayResults?.adjustments[0];
  const highVolumeCorrection = Boolean(
    bestAdjustment && bestAdjustment.added >= Math.max(12, amount * 4),
  );
  const stillDistant = Boolean(bestAdjustment && bestAdjustment.distance > 12);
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
      <section className="tool-surface color-correction">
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
                aria-label="Foto da mistura ou referência"
                accept="image/png,image/jpeg,image/webp"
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
                onClick={() => setPhotoOpen((open) => !open)}
              >
                {photoOpen ? 'Ocultar foto' : 'Mostrar foto'}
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

        {photoReady && (
          <div className="correction-photo-box" hidden={!photoOpen}>
            <div className="correction-photo-bar">
              <div
                className="tool-modes"
                role="group"
                aria-label="Qual cor definir ao clicar na foto"
              >
                <button
                  type="button"
                  aria-pressed={pickRole === 'current'}
                  onClick={() => setPickRole('current')}
                >
                  1 · Definir Cor atual
                </button>
                <button
                  type="button"
                  aria-pressed={pickRole === 'target'}
                  onClick={() => setPickRole('target')}
                >
                  2 · Definir Cor desejada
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
                    ? 'Clique na cor que você quer mudar para definir a Cor atual.'
                    : 'Clique na referência para definir a Cor desejada.'}
                </small>
              )}
            </div>
            <div className="image-canvas-frame correction-photo-frame">
              <canvas
                ref={photoCanvas}
                className="image-canvas"
                aria-label="Foto para capturar cor atual e desejada"
                onPointerMove={(event) => {
                  const coords = pointerCanvasCoords(
                    event.clientX,
                    event.clientY,
                    event.currentTarget,
                  );
                  const ctx = event.currentTarget.getContext('2d');
                  if (!coords || !ctx) return;
                  const { hex } = readCanvasHex(
                    ctx,
                    event.currentTarget,
                    coords.x,
                    coords.y,
                    true,
                  );
                  setHoverHex(hex);
                }}
                onPointerLeave={() => setHoverHex(null)}
                onPointerDown={(event) => {
                  if (event.button !== 0) return;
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
            </div>
          </div>
        )}

        <div className="color-pair correction-pair-cards">
          <div className="correction-step-card">
            <div className="correction-step-head">
              <span className="correction-step-pill">{t.corrector.step1}</span>
            </div>
            <ColorField
              label={t.corrector.currentLabel}
              hex={current}
              onChange={(hex) => {
                setCurrent(hex);
                setCurrentPaint(undefined);
              }}
            />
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
            aria-label="Inverter Cor atual e Cor desejada"
            title="Inverter cores"
            onClick={swapColors}
          >
            <ArrowLeftRight size={16} aria-hidden="true" />
          </button>

          <div className="correction-step-card">
            <div className="correction-step-head">
              <span className="correction-step-pill">{t.corrector.step2}</span>
            </div>
            <ColorField
              label={t.corrector.targetLabel}
              hex={target}
              onChange={(hex) => {
                setTarget(hex);
                setTargetPaint(undefined);
              }}
            />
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
          <label className="correction-drops-inline">
            <span>{t.corrector.dropsOwnedLabel}</span>
            <input
              type="number"
              aria-label="Gotas de tinta existentes"
              min="1"
              max={maximum}
              value={drops}
              onChange={(event) => {
                setDrops(event.target.value);
              }}
            />
          </label>
          <div
            ref={filterGroup}
            className="correction-filters"
            role="group"
            aria-label="Filtrar tintas de ajuste"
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
                      setOwnedOnly(false);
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
            className="tool-primary correction-calc-btn"
            disabled={!candidatePool.length || !validAmount || calculating}
            onClick={() => {
              setHasCalculated(true);
            }}
          >
            <Pipette size={18} aria-hidden="true" /> {t.corrector.calcBtn}
          </button>
        </div>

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
                amount,
                unit: amount === 1 ? t.common.dropSingular : t.common.dropsPlural,
                name: currentPaint?.name ?? current,
              })}
            </h2>
            {displayResults.adjustments.length === 0 ? (
              <p role="status">{t.correctorExtra.noMatchHint}</p>
            ) : (
              <p className="muted">
                {formatMessage(t.correctorExtra.additionsPrompt, {
                  name: targetPaint?.name ?? target,
                })}
              </p>
            )}

            {displayResults.adjustments.length > 0 && (
              <ul ref={resultsGridRef} className="correction-grid">
                {displayResults.adjustments.map((entry, index) => {
                  const delta = colorDistance(target, entry.hex);
                  return (
                    <li key={index} className="correction-card">
                      <ul className="correction-additions-list">
                        {entry.additions.map(({ paint, drops: addedDrops }, idx) => (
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
                        ))}
                      </ul>
                      <dl className="studio-stat-grid" aria-label="Resumo de gotas">
                        <div>
                          <dt>
                            <Droplet size={15} aria-hidden="true" /> + Ajuste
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
                            <Pipette size={15} aria-hidden="true" /> Final ({amount} +{' '}
                            {entry.added})
                          </dt>
                          <dd>
                            <strong>{amount + entry.added}</strong>{' '}
                            {t.common.dropsPlural} · {closenessLabel(delta)}
                          </dd>
                        </div>
                      </dl>
                      <div className="correction-comparison">
                        {[
                          ['Atual', current],
                          ['Resultado', entry.hex],
                          ['Meta', target],
                        ].map(([label, color]) => (
                          <span key={label}>
                            <span style={{ background: color }} aria-hidden="true" />
                            {label} <small>{color}</small>
                          </span>
                        ))}
                      </div>
                      {onMix && (
                        <button
                          type="button"
                          className="tool-secondary correction-open-mix"
                          onClick={() =>
                            onMix(buildMixerPaints(entry.additions), {
                              source: 'correction',
                              currentHex: current,
                              currentDrops: amount,
                              targetHex: target,
                              targetName: targetPaint?.name,
                            })
                          }
                        >
                          Abrir em Misturar tintas{' '}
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
                <details
                  className="studio-disclosure"
                  open={displayResults.adjustments.length === 0}
                >
                  <summary>{t.correctorExtra.cleanRecipesHeading}</summary>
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
                                  background: displayResults.closestPaint.paint.hex,
                                }}
                                aria-hidden="true"
                              />
                              <div className="correction-card-paint-text">
                                <strong>
                                  {displayResults.closestPaint.paint.name}
                                </strong>
                                <small className="correction-paint-meta">
                                  {formatPaintMeta(displayResults.closestPaint.paint)}
                                </small>
                              </div>
                              <strong className="correction-drop-badge">
                                Tinta pronta
                              </strong>
                            </li>
                          </ul>
                          <div className="correction-card-meta-row">
                            <small className="correction-total-hint">
                              1 frasco sem mistura
                            </small>
                            <span className="studio-tag-pill">
                              {closenessLabel(displayResults.closestPaint.distance)}
                            </span>
                          </div>
                          {onMix && (
                            <button
                              type="button"
                              className="tool-secondary correction-open-mix"
                              onClick={() =>
                                onMix(
                                  [{ ...displayResults.closestPaint!.paint, drops: 1 }],
                                  {
                                    source: 'correction-fresh',
                                    targetHex: target,
                                    targetName: targetPaint?.name,
                                  },
                                )
                              }
                            >
                              Abrir em Misturar tintas{' '}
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
                            {recipe.ingredients.map(({ paint, drops: d }, idx) => (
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
                                  {d} {d === 1 ? 'gota' : 'gotas'}
                                </strong>
                              </li>
                            ))}
                          </ul>
                          <div className="correction-card-meta-row">
                            <small className="correction-total-hint">
                              Receita limpa · {total} gotas
                            </small>
                            <span className="studio-tag-pill">
                              {closenessLabel(recipe.distance)}
                            </span>
                          </div>
                          {onMix && (
                            <button
                              type="button"
                              className="tool-secondary correction-open-mix"
                              onClick={() =>
                                onMix(
                                  recipe.ingredients.map(
                                    ({ paint, drops: d }) => ({
                                      ...paint,
                                      drops: d,
                                    }),
                                  ),
                                  {
                                    source: 'correction-fresh',
                                    targetHex: target,
                                    targetName: targetPaint?.name,
                                  },
                                )
                              }
                            >
                              Abrir em Misturar tintas{' '}
                              <ArrowUpRight size={15} aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </details>
              )}

            <p className="muted">
              Estimativa visual pelas cores informadas. Teste em 1 gota antes de
              corrigir todo o lote.
            </p>
          </section>
        )}
        </div>
      )}
    </div>
  );
}
