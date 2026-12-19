import { StudioHeading } from '../../ui/studio-heading';
import { moduleGuides } from '../../domain/module-guides';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { useStaggerEntrance } from '../../ui/studio-motion';
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  navigateStudio,
  onStudioBack,
  readStudioPath,
} from '../../infrastructure/studio-navigation';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  Check,
  ImagePlus,
  Palette,
  Pipette,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { EquivalentsDialog } from '../../ui/equivalents-dialog';
import type { ImageHandoffPayload } from './image-extractor';
import { useCatalog } from '../../infrastructure/use-catalog';
import { closenessLabel, matchPaints } from '../../domain/color/match';
import { StudioLoader } from '../../ui/studio-loader';
import { CatalogStatus } from '../../ui/catalog-status';
import { handleArrowFocus } from '../../ui/keyboard-roving';
import { usePaintCalculation } from './use-paint-calculation';
import type { MixSearchRequest } from './paint-calculation';
import { FilterBar } from '../../ui/filter-bar';
import type { MixOriginNote, RecipePaint } from '../../domain/color/saved-recipe';
import { CatalogPicker } from '../../ui/catalog-picker';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import { PaintInventory } from './paint-inventory';
import {
  paintKey,
  setOwnedPaint,
  useOwnedPaints,
} from '../../infrastructure/use-owned-paints';
import {
  setWishlistPaint,
  useWishlistPaints,
} from '../../infrastructure/use-wishlist-paints';
import { formatMessage } from '../../domain/i18n';
import { ColorField } from '../../ui/color-field';
import {
  importWithChunkReload,
  lazyWithRetry,
} from '../../ui/lazy-retry';
import '../../ui/tool-panels.css';
import './color-tools.css';

const loadImageExtractor = () =>
  importWithChunkReload(() => import('./image-extractor'));
const loadCorrector = () =>
  importWithChunkReload(() => import('./corrector'));

const ImageExtractor = lazyWithRetry(() =>
  loadImageExtractor().then(({ ImageExtractor }) => ({
    default: ImageExtractor,
  })),
);
const Corrector = lazyWithRetry(() =>
  loadCorrector().then(({ Corrector }) => ({ default: Corrector })),
);

const modes = [
  { id: 'inventory', Icon: SlidersHorizontal },
  { id: 'reference', Icon: ImagePlus },
  { id: 'correct', Icon: Pipette },
] as const;
type Mode = (typeof modes)[number]['id'];
type ReferenceTab = 'photo' | 'color';

const modeRoutes: Record<Mode, string> = {
  inventory: '/encontrar-cores',
  reference: '/encontrar-cores/extrair-imagem',
  correct: '/encontrar-cores/corrigir-mistura',
};

function normalizeColorPath(raw = readStudioPath()): string {
  return '/' + raw.split('?')[0]!.replace(/\/+$/, '');
}

function readColorRoute(): { mode: Mode; refTab: ReferenceTab } {
  const path = normalizeColorPath();
  if (path === '/encontrar-cores/extrair-imagem') {
    return { mode: 'reference', refTab: 'photo' };
  }
  if (path === '/encontrar-cores/buscar-tinta') {
    return { mode: 'reference', refTab: 'color' };
  }
  if (path === '/encontrar-cores/corrigir-mistura') {
    return { mode: 'correct', refTab: 'photo' };
  }
  return { mode: 'inventory', refTab: 'photo' };
}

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
    const key = `${item.paint.brand}::${item.paint.name}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= limit) break;
  }
  return unique;
}

export function ColorTools({
  request,
  incomingExtractorImage,
  onMix,
  onSendToAi,
  onOpenBudget,
}: {
  request?: {
    hex: string;
    automatic: boolean;
    context?: string;
    drops?: number;
    paints?: RecipePaint[];
  };
  incomingExtractorImage?: ImageHandoffPayload;
  onMix: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onSendToAi?: (image: { dataUrl: string; fileName: string }) => void;
  onOpenBudget?: () => void;
}) {
  const { t } = useStudioPreferences();
  const { paints, status, brands, retry } = useCatalog();
  const wishlist = useWishlistPaints();
  const owned = useOwnedPaints();
  const [equivPaint, setEquivPaint] = useState<CatalogPaint>();
  const equivDialog = useRef<HTMLDialogElement>(null);
  const photoSnapshotRef = useRef<
    (() => { dataUrl: string; fileName: string } | null) | null
  >(null);
  const [photoReady, setPhotoReady] = useState(false);

  const [localCorrectorRequest, setLocalCorrectorRequest] = useState<{
    hex: string;
    targetHex?: string;
    drops?: number;
    paints?: RecipePaint[];
  }>();

  const [{ mode, refTab, opened }, setTool] = useState<{
    mode: Mode;
    refTab: ReferenceTab;
    opened: ReadonlySet<Mode>;
  }>(() => {
    const initial = readColorRoute();
    return {
      mode: initial.mode,
      refTab: initial.refTab,
      opened: new Set([initial.mode]),
    };
  });

  const setMode = useCallback(
    (next: Mode, syncUrl = true, nextRefTab?: ReferenceTab) => {
      if (syncUrl) {
        const current = normalizeColorPath();
        const nextRoute =
          next === 'reference' && nextRefTab === 'color'
            ? '/encontrar-cores/buscar-tinta'
            : modeRoutes[next];
        if (current.startsWith('/encontrar-cores') && current !== nextRoute) {
          navigateStudio(nextRoute);
        }
      }
      setTool((current) => ({
        mode: next,
        refTab: nextRefTab ?? current.refTab,
        opened: current.opened.has(next)
          ? current.opened
          : new Set([...current.opened, next]),
      }));
    },
    [],
  );

  useEffect(() => {
    function syncFromRoute() {
      const current = normalizeColorPath();
      if (!current.startsWith('/encontrar-cores')) return;
      const parsed = readColorRoute();
      setMode(parsed.mode, false, parsed.refTab);
    }
    const offBack = onStudioBack(syncFromRoute);
    window.addEventListener('studio-navigate', syncFromRoute);
    return () => {
      offBack();
      window.removeEventListener('studio-navigate', syncFromRoute);
    };
  }, [setMode]);

  const [target, setTarget] = useState(request?.hex ?? '#d46b26');
  const [context, setContext] = useState<string | undefined>(request?.context);
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [brand, setBrand] = useState('');
  const [range, setRange] = useState('');
  const [showAll, setShowAll] = useState(!request?.automatic);
  const [showMixes, setShowMixes] = useState(false);
  const [chosen, setChosen] = useState<CatalogPaint[]>([]);
  const [mixMessage, setMixMessage] = useState('');
  const filterGroup = useRef<HTMLDivElement>(null);
  const mixesListRef = useRef<HTMLUListElement>(null);

  const updateTarget = useCallback((hex: string, label?: string) => {
    setTarget(hex);
    setContext(label);
  }, []);

  function resetSearch() {
    setTarget('#d46b26');
    setContext(undefined);
    setBrand('');
    setRange('');
    setOwnedOnly(false);
    setAdvanced(false);
    setChosen([]);
    setMixMessage('');
    setShowMixes(false);
    setShowAll(true);
  }

  const [prevRequest, setPrevRequest] = useState<typeof request>(undefined);
  if (request !== prevRequest) {
    setPrevRequest(request);
    if (request) {
      const nextMode: Mode = request.drops === undefined ? 'reference' : 'correct';
      setTool((current) => ({
        mode: nextMode,
        refTab: nextMode === 'reference' ? 'color' : current.refTab,
        opened: current.opened.has(nextMode)
          ? current.opened
          : new Set([...current.opened, nextMode]),
      }));
      if (request.drops === undefined) {
        setTarget(request.hex);
        setContext(request.context);
        setShowAll(!request.automatic);
      }
    }
  }

  const [prevIncomingImage, setPrevIncomingImage] =
    useState<ImageHandoffPayload | undefined>(undefined);
  if (incomingExtractorImage !== prevIncomingImage) {
    setPrevIncomingImage(incomingExtractorImage);
    if (incomingExtractorImage) {
      setTool((current) => ({
        mode: 'reference',
        refTab: 'photo',
        opened: current.opened.has('reference')
          ? current.opened
          : new Set([...current.opened, 'reference']),
      }));
    }
  }

  const ownedPaints = useMemo(
    () => (owned.size ? paints.filter((paint) => owned.has(paintKey(paint))) : []),
    [paints, owned],
  );

  const ownedDirectMatches = useMemo(() => {
    if (!ownedPaints.length) return [];
    return closestDistinctPaints(target, ownedPaints, 3);
  }, [target, ownedPaints]);

  const ownedMixRequest = useMemo<MixSearchRequest | null>(() => {
    if (mode !== 'reference' || ownedPaints.length < 2) return null;
    return {
      type: 'mix',
      target,
      paints: ownedPaints,
      selected: false,
      advanced: true,
    };
  }, [mode, target, ownedPaints]);

  const { results: ownedRecipes = [], loading: ownedMixing } =
    usePaintCalculation(ownedMixRequest);

  const ranges = useMemo(
    () =>
      [
        ...new Set(
          paints
            .filter((paint) => !brand || paint.brand === brand)
            .map((paint) => paint.range)
            .filter(Boolean),
        ),
      ].sort(),
    [paints, brand],
  );

  const pool = useMemo(
    () =>
      paints.filter(
        (paint) =>
          (!brand || paint.brand === brand) &&
          (!range || paint.range === range) &&
          (!ownedOnly || owned.has(paintKey(paint))),
      ),
    [paints, brand, range, ownedOnly, owned],
  );

  const matches = useMemo(() => {
    if (!paints.length) return null;
    if (!showAll) return matchPaints(target, pool, 1);
    if (brand || range) return matchPaints(target, pool, 12);

    const grouped = new Map<string, ReturnType<typeof matchPaints>>();
    const allRanked = matchPaints(target, pool, pool.length);
    for (const entry of allRanked) {
      const group = grouped.get(entry.paint.brand) ?? [];
      if (group.length < 3) {
        group.push(entry);
        grouped.set(entry.paint.brand, group);
      }
    }
    return [...grouped.values()].flat();
  }, [paints.length, showAll, brand, range, target, pool]);

  const catalogGroups = useMemo(() => {
    if (!matches?.length) return [];
    const groups = new Map<string, typeof matches>();
    for (const match of matches) {
      const list = groups.get(match.paint.brand) ?? [];
      list.push(match);
      groups.set(match.paint.brand, list);
    }
    return [...groups.entries()];
  }, [matches]);

  const mixRequest = useMemo<MixSearchRequest | null>(() => {
    if (
      mode !== 'reference' ||
      !showMixes ||
      !paints.length ||
      chosen.length === 1
    )
      return null;
    return {
      type: 'mix',
      target,
      paints: chosen.length ? chosen : pool,
      selected: chosen.length > 0,
      advanced,
    };
  }, [mode, showMixes, paints.length, target, pool, advanced, chosen]);

  const {
    results: recipes = [],
    loading: mixing,
    failed: mixFailed,
  } = usePaintCalculation(mixRequest);

  useStaggerEntrance(
    mixesListRef,
    ':scope > li',
    recipes.map((recipe) => recipe.hex).join(','),
  );

  const handlePhotoReadyChange = useCallback(
    (
      isReady: boolean,
      getSnapshot: () => { dataUrl: string; fileName: string } | null,
    ) => {
      setPhotoReady(isReady);
      photoSnapshotRef.current = getSnapshot;
    },
    [],
  );

  const showTargetMatches = refTab === 'color' || photoReady;
  const routePath = normalizeColorPath();
  const isBrandsRoute = routePath === '/encontrar-cores/marcas';
  const isInventoryRoute = routePath === '/encontrar-cores/minhas-tintas';
  const isImageRoute = routePath === '/encontrar-cores/extrair-imagem';
  const isCorrectRoute = routePath === '/encontrar-cores/corrigir-mistura';
  const headingTitle = isBrandsRoute
    ? t.colorModes.brands
    : isInventoryRoute
      ? t.colorModes.inventory
      : isImageRoute
        ? t.colorModes.image
        : isCorrectRoute
          ? t.colorModes.correct
          : t.pages.colorTools.title;

  const headingDescription = isBrandsRoute
    ? t.colorModeHints.brands
    : isInventoryRoute
      ? t.colorModeHints.inventory
      : isImageRoute
        ? t.colorModeHints.image
        : isCorrectRoute
          ? t.colorModeHints.correct
          : t.pages.colorTools.description;

  const headingGuide = isBrandsRoute
    ? moduleGuides.colorBrands
    : mode === 'reference'
      ? refTab === 'photo'
        ? moduleGuides.colorImage
        : moduleGuides.colorSearch
      : mode === 'correct'
        ? moduleGuides.colorCorrect
        : moduleGuides.colorInventory;

  return (
    <div className="tool-page color-tool">
      <StudioHeading
        title={headingTitle}
        description={headingDescription}
        guide={headingGuide}
      />

      <div className="color-studio-dock">
        <div
          className="tool-modes color-mode-tabs"
          role="group"
          aria-label={t.colorModesLabel}
          onKeyDown={(event) => handleArrowFocus(event)}
        >
          {modes.map(({ id, Icon }, index) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onPointerEnter={() => {
                if (id === 'reference') void loadImageExtractor();
                if (id === 'correct') void loadCorrector();
              }}
              onFocus={() => {
                if (id === 'reference') void loadImageExtractor();
                if (id === 'correct') void loadCorrector();
              }}
              onClick={() => setMode(id)}
            >
              <span className="color-step-num" aria-hidden="true">
                {index + 1}
              </span>
              <Icon size={16} aria-hidden="true" />
              {id === 'inventory'
                ? t.colorModes.inventory
                : id === 'reference'
                  ? t.colorModes.reference
                  : t.colorModes.correct}
              {id === 'inventory' && owned.size > 0 && (
                <span className="color-mode-count" aria-hidden="true">
                  {owned.size}
                </span>
              )}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="color-bench-badge"
          onClick={() => setMode('inventory')}
        >
          <SlidersHorizontal size={14} aria-hidden="true" />
          <span>
            {owned.size > 0
              ? formatMessage(t.colorSearch.benchBadgeCount, {
                  count: owned.size,
                })
              : t.colorSearch.benchBadgeEmpty}
          </span>
        </button>
      </div>

      {mode === 'inventory' && (
        <PaintInventory
          paints={paints}
          brands={brands}
          status={status}
          retry={retry}
          onMix={onMix}
          onFindSimilar={(hex, name) => {
            updateTarget(hex, `Cores próximas de ${name}`);
            setShowAll(true);
            setMode('reference', true, 'color');
          }}
          onEquivalents={(paint) => {
            setEquivPaint(paint);
            equivDialog.current?.showModal();
          }}
          onExtractImage={() => setMode('reference', true, 'photo')}
          onOpenColorPicker={() => setMode('reference', true, 'color')}
          onOpenBudget={onOpenBudget}
        />
      )}

      {opened.has('reference') && (
        <div
          className="color-search-workbench reference-workbench"
          hidden={mode !== 'reference'}
        >
          <section className="tool-surface reference-input-panel">
            <div
              className="tool-modes reference-input-switch"
              role="group"
              aria-label={t.colorModes.reference}
            >
              <button
                type="button"
                aria-pressed={refTab === 'photo'}
                onClick={() => setMode('reference', true, 'photo')}
              >
                <ImagePlus size={15} aria-hidden="true" />{' '}
                {t.colorModes.image}
              </button>
              <button
                type="button"
                aria-pressed={refTab === 'color'}
                onClick={() => setMode('reference', true, 'color')}
              >
                <Palette size={15} aria-hidden="true" />{' '}
                {t.colorModes.search}
              </button>
            </div>

            <div hidden={refTab !== 'photo'}>
              <Suspense
                fallback={
                  <div className="reference-loader">
                    <p role="status" className="muted">
                      Abrindo o extrator de imagem…
                    </p>
                  </div>
                }
              >
                <ImageExtractor
                  stageOnly
                  paints={paints}
                  owned={owned}
                  incomingImage={incomingExtractorImage}
                  onOpenInventory={() => setMode('inventory')}
                  onLivePick={(hex) => updateTarget(hex, undefined)}
                  onReadyChange={handlePhotoReadyChange}
                  onPick={(hex) => updateTarget(hex, undefined)}
                  onMix={onMix}
                />
              </Suspense>
            </div>

            {refTab === 'color' && (
              <div className="reference-color-controls">
                <div className="color-search-top">
                  <ColorField
                    label={t.colorSearch.targetLabel}
                    hex={target}
                    onChange={(hex) => updateTarget(hex, undefined)}
                  />
                  <div className="color-search-copy">
                    <h2>{t.colorSearch.heading}</h2>
                    {context && <p className="muted">{context}</p>}
                  </div>
                </div>

                <div className="color-search-actions">
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={resetSearch}
                  >
                    <RotateCcw size={15} aria-hidden="true" /> {t.common.reset}
                  </button>
                </div>

                <div
                  ref={filterGroup}
                  className="color-filters-open"
                  role="group"
                  aria-label={t.colorSearch.brandLabel}
                >
                  <FilterBar
                    as="div"
                    variant="inline"
                    resetLabel={t.common.clearFilters}
                    selects={[
                      {
                        label: t.colorSearch.brandLabel,
                        value: brand,
                        emptyLabel: t.colorSearch.allBrands,
                        options: brands,
                        onChange: (next) => {
                          setBrand(next);
                          setRange('');
                          setShowAll(true);
                        },
                      },
                      {
                        label: t.colorSearch.rangeLabel,
                        value: range,
                        emptyLabel: t.colorSearch.allRanges,
                        options: ranges,
                        onChange: (next) => {
                          setRange(next);
                          setShowAll(true);
                        },
                      },
                    ]}
                    toggles={[
                      {
                        label: t.colorSearch.onlyOwned,
                        checked: ownedOnly,
                        onChange: (checked) => {
                          setOwnedOnly(checked);
                          setShowAll(true);
                        },
                      },
                      {
                        label: t.colorSearch.includeThree,
                        checked: advanced,
                        onChange: setAdvanced,
                      },
                    ]}
                    onReset={
                      brand || range || advanced || ownedOnly
                        ? () => {
                            setBrand('');
                            setRange('');
                            setAdvanced(false);
                            setOwnedOnly(false);
                            setShowAll(true);
                            filterGroup.current
                              ?.querySelector<HTMLSelectElement>('select')
                              ?.focus();
                          }
                        : undefined
                    }
                  />
                </div>
              </div>
            )}
          </section>

          <div className="color-search-results reference-results-col">
            {showTargetMatches && (
              <section className="tool-surface reference-target-summary">
                {refTab === 'photo' ? (
                  <ColorField
                    label={t.imageExtractor.selectedPointLabel}
                    hex={target}
                    onChange={(hex) => updateTarget(hex, undefined)}
                  />
                ) : (
                  <div className="reference-target-summary-head">
                    <span
                      className="catalog-swatch"
                      style={{ background: target }}
                      aria-hidden="true"
                    />
                    <div>
                      <strong>{t.colorSearch.targetLabel}</strong>
                      <code>{target.toUpperCase()}</code>
                    </div>
                  </div>
                )}
                <div className="reference-target-shortcuts">
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => {
                      setLocalCorrectorRequest({
                        hex: target,
                        targetHex: target,
                      });
                      setMode('correct');
                    }}
                  >
                    <Pipette size={14} aria-hidden="true" />{' '}
                    {t.imageExtractor.correctThisColor}
                  </button>
                  {onSendToAi && photoReady && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => {
                        const snap = photoSnapshotRef.current?.();
                        if (snap) onSendToAi(snap);
                      }}
                    >
                      <Sparkles size={14} aria-hidden="true" />{' '}
                      {t.imageExtractor.sendToAiBtn}
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* 1º Bloco: O que você já tem na bancada */}
            <section className="tool-surface reference-owned-card">
              <div className="studio-card-head">
                <h2>{t.imageExtractor.ownedSectionTitle}</h2>
                <span className="studio-tag-pill is-sky">
                  {owned.size}{' '}
                  {owned.size === 1
                    ? t.common.paintSingular
                    : t.common.paintsPlural}
                </span>
              </div>

              {ownedPaints.length === 0 ? (
                <div className="reference-owned-empty">
                  <p className="muted">{t.imageExtractor.ownedEmptyHint}</p>
                  <button
                    type="button"
                    className="tool-primary tool-compact"
                    onClick={() => setMode('inventory')}
                  >
                    <ArrowLeft size={14} aria-hidden="true" />{' '}
                    {t.imageExtractor.listOwnedBtn}
                  </button>
                </div>
              ) : !showTargetMatches ? (
                <div className="reference-owned-empty">
                  <div className="inventory-swatch-preview" aria-hidden="true">
                    {ownedPaints.slice(0, 14).map((paint) => (
                      <span
                        key={paintKey(paint)}
                        style={{ background: paint.hex }}
                        title={`${paint.name} (${paint.brand})`}
                      />
                    ))}
                  </div>
                  <p className="muted">
                    {formatMessage(t.inventory.readyWithStock, {
                      count: ownedPaints.length,
                    })}
                  </p>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => setMode('inventory')}
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />{' '}
                    {t.imageExtractor.listOwnedBtn}
                  </button>
                </div>
              ) : (
                <>
                  <ul className="image-match-list">
                    {ownedDirectMatches.map(({ paint, distance }) => (
                      <li key={`owned-${paintKey(paint)}`}>
                        <div className="image-match-swatches" aria-hidden="true">
                          <span style={{ background: target }} />
                          <span style={{ background: paint.hex }} />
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
                        <div className="image-match-actions">
                          <button
                            type="button"
                            className="tool-secondary image-match-btn"
                            onClick={() => onMix([{ ...paint, drops: 1 }])}
                          >
                            {t.imageExtractor.openMixBtn}{' '}
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {ownedPaints.length === 1 ? (
                    <p className="muted image-owned-note">
                      {t.imageExtractor.ownedMixNeedTwo}
                    </p>
                  ) : (
                    <div className="image-owned-recipe-box">
                      <h3>{t.imageExtractor.ownedMixTitle}</h3>
                      {ownedMixing && (
                        <StudioLoader
                          label={t.imageExtractor.ownedMixCalculating}
                        />
                      )}
                      {!ownedMixing && ownedRecipes[0] && (
                        <div className="image-owned-recipe">
                          <div
                            className="image-match-swatches"
                            aria-hidden="true"
                          >
                            <span style={{ background: target }} />
                            <span
                              style={{ background: ownedRecipes[0].hex }}
                            />
                          </div>
                          <div className="image-owned-recipe-meta">
                            <small className="image-match-badge">
                              {closenessLabel(ownedRecipes[0].distance, true)} ·{' '}
                              {ownedRecipes[0].hex}
                            </small>
                            <ul>
                              {ownedRecipes[0].ingredients.map(
                                ({ paint, drops }, idx) => (
                                  <li
                                    key={`${paint.brand}-${paint.name}-${idx}`}
                                  >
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
                        </div>
                      )}
                      {!ownedMixing && !ownedRecipes.length && (
                        <p className="muted image-owned-note">
                          {t.imageExtractor.ownedMixNone}
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>

            {/* 2º Bloco: Do catálogo geral + misturas sob demanda */}
            {showTargetMatches && (
              <section className="tool-surface color-catalog-results">
              <div className="color-results-head">
                <div className="color-results-title">
                  <h2 id="color-search-results" tabIndex={-1}>
                    {showAll
                      ? t.colorSearch.resultsMultiple
                      : t.colorSearch.resultsSingle}
                  </h2>
                  {!showAll && matches?.[0] && (
                    <span className="studio-tag-pill">
                      {closenessLabel(matches[0].distance)}
                    </span>
                  )}
                  {showAll && matches && matches.length > 0 && (
                    <small className="color-results-count">
                      {`${matches.length} ${
                        matches.length === 1
                          ? t.common.paintSingular
                          : t.common.paintsPlural
                      } · ${catalogGroups.length} ${
                        catalogGroups.length === 1
                          ? t.colorSearch.catalogSingular
                          : t.colorSearch.catalogsPlural
                      }`}
                    </small>
                  )}
                </div>
                <div className="reference-catalog-toggles">
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    aria-expanded={showMixes}
                    onClick={() => setShowMixes((visible) => !visible)}
                  >
                    <Search size={14} aria-hidden="true" />{' '}
                    {showMixes
                      ? t.colorSearch.hideMixes
                      : t.colorSearch.showMixes}
                  </button>
                  {matches && matches.length > 0 && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact color-more-btn"
                      onClick={() => setShowAll((current) => !current)}
                    >
                      {showAll
                        ? t.colorSearch.showOnlyClosest
                        : t.colorSearch.showMorePaints}
                    </button>
                  )}
                </div>
              </div>

              <CatalogStatus status={status} retry={retry} />

              {matches && !matches.length && (
                <div className="inventory-empty-box">
                  <p>
                    {ownedOnly && !owned.size
                      ? 'Nenhuma tinta marcada em Minhas tintas. Adicione cores no Passo 1 ou desmarque o filtro.'
                      : 'Nenhuma tinta encontrada.'}
                  </p>
                  {ownedOnly && !owned.size && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => setMode('inventory')}
                    >
                      <SlidersHorizontal size={15} aria-hidden="true" />{' '}
                      {t.colorSearch.goToInventory}
                    </button>
                  )}
                </div>
              )}

              {matches && matches.length > 0 && showAll && (
                <div
                  className={
                    catalogGroups.length === 1
                      ? 'color-catalog-groups is-single'
                      : 'color-catalog-groups'
                  }
                >
                  {catalogGroups.map(([catalogBrand, items]) => (
                    <section
                      className="color-catalog-group"
                      key={catalogBrand}
                      aria-label={catalogBrand}
                    >
                      <div className="color-catalog-group-head">
                        <h3>{catalogBrand}</h3>
                        <span>
                          {items.length} {items.length === 1 ? 'cor' : 'cores'}
                        </span>
                      </div>
                      <ul
                        className={
                          catalogGroups.length === 1
                            ? 'color-catalog-list is-single-columns'
                            : 'color-catalog-list'
                        }
                      >
                        {items.map(({ paint }, index) => {
                          const k = paintKey(paint);
                          const isOwned = owned.has(k);
                          const isWanted = wishlist.has(k);
                          return (
                            <li
                              key={paint.code || paint.name + index}
                              className="color-result-item"
                            >
                              <button
                                className="swatch-action color-swatch-row"
                                onClick={() => onMix([{ ...paint, drops: 1 }])}
                              >
                                <span
                                  className="swatch-block"
                                  style={{ background: paint.hex }}
                                  aria-hidden="true"
                                />
                                <span className="color-swatch-meta">
                                  <span className="sr-only">Usar tinta </span>
                                  <strong>{paint.name}</strong>
                                  <small className="muted">
                                    {[paint.code, paint.range]
                                      .filter(Boolean)
                                      .join(' · ') || paint.hex}
                                  </small>
                                </span>
                                <ArrowUpRight
                                  className="color-swatch-arrow"
                                  size={15}
                                  aria-hidden="true"
                                />
                              </button>
                              <div className="color-result-tools">
                                <button
                                  type="button"
                                  className={`paint-square-action${isOwned ? ' is-wanted' : ''}`}
                                  aria-pressed={isOwned}
                                  title={`${t.colorSearch.markOwned}: ${paint.name}`}
                                  aria-label={`${t.colorSearch.markOwned}: ${paint.name}`}
                                  onClick={() =>
                                    setOwnedPaint(paint, !isOwned)
                                  }
                                >
                                  <Check size={12} aria-hidden="true" />{' '}
                                  {t.colorSearch.markOwned}
                                </button>
                                <button
                                  type="button"
                                  className={`paint-square-action${isWanted ? ' is-wanted' : ''}`}
                                  aria-pressed={isWanted}
                                  title={`${isWanted ? t.wishlist.inWishlistLabel : t.wishlist.wantBtn}: ${paint.name}`}
                                  aria-label={`${isWanted ? t.wishlist.inWishlistLabel : t.wishlist.wantBtn}: ${paint.name}`}
                                  onClick={() =>
                                    setWishlistPaint(paint, !isWanted)
                                  }
                                >
                                  <Bookmark size={12} aria-hidden="true" />
                                  {isWanted
                                    ? t.wishlist.inWishlistLabel
                                    : t.wishlist.wantBtn}
                                </button>
                                <button
                                  type="button"
                                  className="paint-square-action"
                                  aria-label={`${t.brandCatalog.equivalentsBtn}: ${paint.name}`}
                                  onClick={() => {
                                    setEquivPaint(paint);
                                    equivDialog.current?.showModal();
                                  }}
                                >
                                  <ArrowLeftRight
                                    size={12}
                                    aria-hidden="true"
                                  />
                                  {t.brandCatalog.equivalentsShort}
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              )}

              {matches && matches.length > 0 && !showAll && (
                <ul className="swatch-grid">
                  {matches.map(({ paint }, index) => {
                    const k = paintKey(paint);
                    const isOwned = owned.has(k);
                    const isWanted = wishlist.has(k);
                    return (
                      <li
                        key={paint.code || paint.name + index}
                        className="color-result-item"
                      >
                        <button
                          className="swatch-action"
                          onClick={() => onMix([{ ...paint, drops: 1 }])}
                        >
                          <span
                            className="swatch-block"
                            style={{ background: paint.hex }}
                            aria-hidden="true"
                          />
                          <span className="sr-only">Usar tinta </span>
                          <strong>{paint.name}</strong>
                          <small>{formatPaintMeta(paint)}</small>
                          <span className="swatch-link">
                            {t.colorSearch.openInMixer}{' '}
                            <ArrowUpRight size={15} aria-hidden="true" />
                          </span>
                        </button>
                        <div className="color-result-tools">
                          <button
                            type="button"
                            className={`paint-square-action${isOwned ? ' is-wanted' : ''}`}
                            aria-pressed={isOwned}
                            title={`${t.colorSearch.markOwned}: ${paint.name}`}
                            aria-label={`${t.colorSearch.markOwned}: ${paint.name}`}
                            onClick={() => setOwnedPaint(paint, !isOwned)}
                          >
                            <Check size={12} aria-hidden="true" />{' '}
                            {t.colorSearch.markOwned}
                          </button>
                          <button
                            type="button"
                            className={`paint-square-action${isWanted ? ' is-wanted' : ''}`}
                            aria-pressed={isWanted}
                            title={`${isWanted ? t.wishlist.inWishlistLabel : t.wishlist.wantBtn}: ${paint.name}`}
                            aria-label={`${isWanted ? t.wishlist.inWishlistLabel : t.wishlist.wantBtn}: ${paint.name}`}
                            onClick={() =>
                              setWishlistPaint(paint, !isWanted)
                            }
                          >
                            <Bookmark size={12} aria-hidden="true" />
                            {isWanted
                              ? t.wishlist.inWishlistLabel
                              : t.wishlist.wantBtn}
                          </button>
                          <button
                            type="button"
                            className="paint-square-action"
                            aria-label={`${t.brandCatalog.equivalentsBtn}: ${paint.name}`}
                            onClick={() => {
                              setEquivPaint(paint);
                              equivDialog.current?.showModal();
                            }}
                          >
                            <ArrowLeftRight size={12} aria-hidden="true" />
                            {t.brandCatalog.equivalentsShort}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
            )}

            {showTargetMatches && showMixes && (
              <section className="tool-surface color-mixes-card">
                <div className="color-mixes-bar">
                  <div>
                    <h2>{t.colorSearch.mixesTitle}</h2>
                    <p className="muted">{t.colorSearch.mixesDesc}</p>
                  </div>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    aria-expanded={showMixes}
                    onClick={() => setShowMixes(false)}
                  >
                    {t.colorSearch.hideMixes}
                  </button>
                </div>
                <details className="studio-disclosure">
                  <summary>Escolher duas ou três tintas</summary>
                  <ul>
                    {chosen.map((paint) => (
                      <li key={paintKey(paint)}>
                        {paint.name} · {paint.brand}
                        <button
                          type="button"
                          className="tool-secondary"
                          aria-label={`Retirar ${paint.name} da mistura sugerida`}
                          onClick={() => {
                            setChosen((current) =>
                              current.filter((item) => item !== paint),
                            );
                            setMixMessage('');
                          }}
                        >
                          Retirar
                        </button>
                      </li>
                    ))}
                  </ul>
                  {chosen.length < 3 && (
                    <CatalogPicker
                      selected={{
                        name: 'Selecionar tinta',
                        hex: '#808080',
                        brand: '',
                      }}
                      action="Adicionar tinta à busca"
                      onSelect={(paint) => {
                        if (
                          chosen.some(
                            (item) => paintKey(item) === paintKey(paint),
                          )
                        ) {
                          setMixMessage(
                            'Essa tinta já está na mistura sugerida.',
                          );
                          return;
                        }
                        setChosen((current) => [...current, paint]);
                        setMixMessage('');
                      }}
                    />
                  )}
                  {mixMessage && <p role="status">{mixMessage}</p>}
                </details>
                {mixing && (
                  <StudioLoader label={t.colorSearch.calculatingMixes} />
                )}
                {mixFailed && (
                  <p role="alert">
                    Não foi possível calcular as misturas. Reabra as sugestões
                    para tentar novamente.
                  </p>
                )}
                {!mixing && !mixFailed && !recipes.length && (
                  <p>
                    {chosen.length === 1
                      ? 'Escolha mais uma tinta para calcular as proporções.'
                      : 'Nenhuma mistura sugerida para esta busca.'}
                  </p>
                )}
                {!mixing && !mixFailed && recipes.length > 0 && (
                  <ul ref={mixesListRef} className="formula-list">
                    {recipes.map((recipe, index) => {
                      const allOwned =
                        owned.size > 0 &&
                        recipe.ingredients.every(({ paint }) =>
                          owned.has(paintKey(paint)),
                        );
                      return (
                        <li key={index}>
                          <span
                            className="swatch-block"
                            style={{ background: recipe.hex }}
                            aria-hidden="true"
                          />
                          <div>
                            <strong>{recipe.hex}</strong> ·{' '}
                            {closenessLabel(recipe.distance)}
                            {allOwned && (
                              <span className="studio-tag-pill is-sky">
                                {t.colorSearch.allOwnedBadge}
                              </span>
                            )}
                            <p>
                              Alvo {target}{' '}
                              <span
                                className="catalog-swatch"
                                style={{ background: target }}
                                aria-hidden="true"
                              />
                            </p>
                            <ul>
                              {recipe.ingredients.map(
                                ({ paint, drops }, ingredient) => (
                                  <li key={ingredient}>
                                    {drops} gotas · {paint.brand} {paint.name}{' '}
                                    {[paint.range, paint.code]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </li>
                                ),
                              )}
                            </ul>
                          </div>
                          <button
                            className="tool-secondary"
                            onClick={() =>
                              onMix(
                                recipe.ingredients.map(({ paint, drops }) => ({
                                  ...paint,
                                  drops,
                                })),
                              )
                            }
                          >
                            {t.colorSearch.openInMixer}{' '}
                            <ArrowUpRight size={16} aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            )}

            <p className="muted">{t.colorSearch.approxNote}</p>
          </div>
        </div>
      )}

      {opened.has('correct') && (
        <div hidden={mode !== 'correct'}>
          <Suspense
            fallback={
              <section className="tool-surface">
                <p role="status" className="muted">
                  Abrindo o corretor de mistura…
                </p>
              </section>
            }
          >
            <Corrector
              request={
                localCorrectorRequest ??
                (request?.drops === undefined ? undefined : request)
              }
              onMix={onMix}
            />
          </Suspense>
        </div>
      )}

      <EquivalentsDialog
        dialogRef={equivDialog}
        paint={equivPaint}
        paints={paints}
        onClose={() => setEquivPaint(undefined)}
        onMix={(mixPaints) => onMix(mixPaints)}
      />
    </div>
  );
}
