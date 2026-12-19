import { StudioHeading } from '../../ui/studio-heading';
import { moduleGuides } from '../../domain/module-guides';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { useStaggerEntrance } from '../../ui/studio-motion';
import {
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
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
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Grid2x2,
  ImagePlus,
  Pipette,
  RotateCcw,
  Search,
  SlidersHorizontal,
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
import { BrandCatalog } from './brand-catalog';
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
  { id: 'search', Icon: Search },
  { id: 'image', Icon: ImagePlus },
  { id: 'brands', Icon: Grid2x2 },
  { id: 'correct', Icon: Pipette },
] as const;
type Mode = (typeof modes)[number]['id'];

const modeRoutes: Record<Mode, string> = {
  search: '/encontrar-cores',
  brands: '/encontrar-cores/marcas',
  inventory: '/encontrar-cores/minhas-tintas',
  image: '/encontrar-cores/extrair-imagem',
  correct: '/encontrar-cores/corrigir-mistura',
};

function readColorMode(): Mode {
  const path = '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
  if (path === modeRoutes.brands) return 'brands';
  if (path === modeRoutes.inventory) return 'inventory';
  if (path === modeRoutes.image) return 'image';
  if (path === modeRoutes.correct) return 'correct';
  return 'search';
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
  const [equivPaint, setEquivPaint] = useState<CatalogPaint>();
  const equivDialog = useRef<HTMLDialogElement>(null);
  const [localCorrectorRequest, setLocalCorrectorRequest] = useState<{
    hex: string;
    targetHex?: string;
    drops?: number;
    paints?: RecipePaint[];
  }>();
  const [{ mode, opened }, setTool] = useState<{
    mode: Mode;
    opened: ReadonlySet<Mode>;
  }>(() => {
    const initial = readColorMode();
    return { mode: initial, opened: new Set([initial]) };
  });
  const setMode = useCallback((next: Mode, syncUrl = true) => {
    if (syncUrl) {
      const current = '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
      const nextRoute = modeRoutes[next];
      if (current.startsWith('/encontrar-cores') && current !== nextRoute) {
        navigateStudio(nextRoute);
      }
    }
    setTool((current) =>
      current.mode === next
        ? current
        : {
            mode: next,
            opened: current.opened.has(next)
              ? current.opened
              : new Set([...current.opened, next]),
          },
    );
  }, []);
  useEffect(() => {
    function syncFromRoute() {
      const current = '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
      if (!current.startsWith('/encontrar-cores')) return;
      setMode(readColorMode(), false);
    }
    const offBack = onStudioBack(syncFromRoute);
    window.addEventListener('studio-navigate', syncFromRoute);
    return () => {
      offBack();
      window.removeEventListener('studio-navigate', syncFromRoute);
    };
  }, [setMode]);
  const [target, setTarget] = useState(request?.hex ?? '#d46b26');
  const owned = useOwnedPaints();
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [advanced, setAdvanced] = useState(false);
  const [brand, setBrand] = useState('');
  const [range, setRange] = useState('');
  const [searchRequested, setSearchRequested] = useState(true);
  const [showAll, setShowAll] = useState(!request?.automatic);
  const [showMixes, setShowMixes] = useState(false);
  const [chosen, setChosen] = useState<CatalogPaint[]>([]);
  const [mixMessage, setMixMessage] = useState('');
  const filterGroup = useRef<HTMLDivElement>(null);
  const searchHeading = useRef<HTMLHeadingElement>(null);
  const searchResults = useRef<HTMLHeadingElement>(null);
  const mixesListRef = useRef<HTMLUListElement>(null);
  const imageTransfer = useRef(false);
  const [context, setContext] = useState<string>();
  const updateTarget = useCallback(
    (hex: string, search = true, label?: string) => {
      setTarget(hex);
      setContext(label);
      setSearchRequested(search);
    },
    [],
  );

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
    setSearchRequested(true);
  }
  const [prevRequest, setPrevRequest] = useState<typeof request>(undefined);
  if (request !== prevRequest) {
    setPrevRequest(request);
    if (request) {
      const nextMode: Mode = request.drops === undefined ? 'search' : 'correct';
      if (mode !== nextMode) {
        setTool({
          mode: nextMode,
          opened: opened.has(nextMode) ? opened : new Set([...opened, nextMode]),
        });
      }
      if (request.drops === undefined) {
        setTarget(request.hex);
        setContext(request.context);
        setSearchRequested(request.automatic);
        setShowAll(!request.automatic);
      }
    }
  }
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
    if (!searchRequested || !paints.length) return null;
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
  }, [searchRequested, paints.length, showAll, brand, range, target, pool]);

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
      mode !== 'search' ||
      !searchRequested ||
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
  }, [
    mode,
    searchRequested,
    showMixes,
    paints.length,
    target,
    pool,
    advanced,
    chosen,
  ]);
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

  useLayoutEffect(() => {
    if (!imageTransfer.current || mode !== 'search') return;
    const destination = searchResults.current ?? searchHeading.current;
    destination?.focus();
    if (searchResults.current || retry) imageTransfer.current = false;
  }, [mode, matches, retry]);

  return (
    <div className="tool-page color-tool">
      <StudioHeading
        title={
          mode === 'search'
            ? t.pages.colorTools.title
            : t.colorModes[mode]
        }
        description={
          mode === 'search'
            ? t.pages.colorTools.description
            : t.colorModeHints[mode]
        }
        guide={
          mode === 'brands'
            ? moduleGuides.colorBrands
            : mode === 'inventory'
              ? moduleGuides.colorInventory
              : mode === 'image'
                ? moduleGuides.colorImage
                : mode === 'correct'
                  ? moduleGuides.colorCorrect
                  : moduleGuides.colorSearch
        }
      />

      <div className="color-studio-dock">
        <div
          className="tool-modes color-mode-tabs"
          role="group"
          aria-label={t.colorModesLabel}
          onKeyDown={(event) => handleArrowFocus(event)}
        >
          {modes.map(({ id, Icon }) => (
            <button
              key={id}
              aria-pressed={mode === id}
              onPointerEnter={() => {
                if (id === 'image') void loadImageExtractor();
                if (id === 'correct') void loadCorrector();
              }}
              onFocus={() => {
                if (id === 'image') void loadImageExtractor();
                if (id === 'correct') void loadCorrector();
              }}
              onClick={() => setMode(id)}
            >
              <Icon size={17} aria-hidden="true" />
              {t.colorModes[id]}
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

      {mode === 'search' && (
        <div className="color-search-workbench">
          <section className="tool-surface color-search">
            <div className="color-search-top">
              <ColorField
                label={t.colorSearch.targetLabel}
                hex={target}
                onChange={updateTarget}
              />
              <div className="color-search-copy">
                <h2 ref={searchHeading} tabIndex={-1}>
                  {t.colorSearch.heading}
                </h2>
                {context && <p className="muted">{context}</p>}
                <CatalogStatus status={status} retry={retry} />
              </div>
            </div>

            <div className="color-search-actions">
              <button
                className="tool-primary"
                disabled={!paints.length}
                onClick={() => {
                  setSearchRequested(true);
                  searchResults.current?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                  });
                }}
              >
                <Search size={17} aria-hidden="true" />{' '}
                {t.colorSearch.searchBtn}
              </button>
              {matches && (
                <button
                  type="button"
                  className="tool-secondary"
                  aria-expanded={showMixes}
                  onClick={() => setShowMixes((visible) => !visible)}
                >
                  {showMixes
                    ? t.colorSearch.hideMixes
                    : t.colorSearch.showMixes}
                </button>
              )}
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
          </section>

          <div className="color-search-results">
            {!matches ? (
              <section className="tool-surface color-results-idle">
                {!paints.length ? (
                  <CatalogStatus status={status} retry={retry} />
                ) : (
                  <p className="muted">{t.colorSearch.readyPrompt}</p>
                )}
              </section>
            ) : (
              <div className="tool-results">
                <section className="tool-surface color-catalog-results">
                  <div className="color-results-head">
                    <div className="color-results-title">
                      <h2
                        id="color-search-results"
                        ref={searchResults}
                        tabIndex={-1}
                      >
                        {showAll
                          ? t.colorSearch.resultsMultiple
                          : t.colorSearch.resultsSingle}
                      </h2>
                      {!showAll && matches[0] && (
                        <span className="studio-tag-pill">
                          {closenessLabel(matches[0].distance)}
                        </span>
                      )}
                      {showAll && matches.length > 0 && (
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
                    {matches.length > 0 && (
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

                  {!matches.length && (
                    <div className="inventory-empty-box">
                      <p>
                        {ownedOnly && !owned.size
                          ? 'Nenhuma tinta marcada em Minhas tintas. Adicione cores na aba Minhas tintas ou desmarque o filtro.'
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

                  {showAll ? (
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
                              {items.length}{' '}
                              {items.length === 1 ? 'cor' : 'cores'}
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
                                    onClick={() =>
                                      onMix([{ ...paint, drops: 1 }])
                                    }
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
                  ) : (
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

                {showMixes && (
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
                        Não foi possível calcular as misturas. Reabra as
                        sugestões para tentar novamente.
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
                                        {drops} gotas · {paint.brand}{' '}
                                        {paint.name}{' '}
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
                                    recipe.ingredients.map(
                                      ({ paint, drops }) => ({
                                        ...paint,
                                        drops,
                                      }),
                                    ),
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
            )}
          </div>
        </div>
      )}

      {mode === 'brands' && (
        <BrandCatalog
          paints={paints}
          brands={brands}
          owned={owned}
          status={status}
          retry={retry}
          onMix={onMix}
          onFindSimilar={(hex, name) => {
            updateTarget(hex, true, `Cores próximas de ${name}`);
            setShowAll(true);
            setMode('search');
          }}
        />
      )}

      {mode === 'inventory' && (
        <PaintInventory
          paints={paints}
          status={status}
          retry={retry}
          onMix={onMix}
          onFindSimilar={(hex, name) => {
            updateTarget(hex, true, `Cores próximas de ${name}`);
            setShowAll(true);
            setMode('search');
          }}
          onBrowseBrands={() => setMode('brands')}
          onExtractImage={() => setMode('image')}
          onOpenBudget={onOpenBudget}
        />
      )}

      {opened.has('image') && (
        <div hidden={mode !== 'image'}>
          <Suspense
            fallback={
              <section className="tool-surface">
                <p role="status" className="muted">
                  Abrindo o extrator de imagem…
                </p>
              </section>
            }
          >
            <ImageExtractor
              paints={paints}
              owned={owned}
              incomingImage={incomingExtractorImage}
              onOpenInventory={() => setMode('inventory')}
              onMix={onMix}
              onPick={(hex) => {
                imageTransfer.current = true;
                updateTarget(hex, true, 'Cor da imagem de referência');
                setShowAll(true);
                setMode('search');
              }}
              onCorrectHex={(hex) => {
                setLocalCorrectorRequest({ hex, targetHex: hex });
                setMode('correct');
              }}
              onSendToAi={onSendToAi}
            />
          </Suspense>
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
