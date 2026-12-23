import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  ArrowUpRight,
  Bookmark,
  Ellipsis,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import {
  formatPaintMeta,
  searchCatalog,
  type CatalogPaint,
} from '../../domain/color/catalog';
import {
  classifyPaintFinish,
  paintFinishOrder,
  type PaintFinish,
} from '../../domain/color/finish';
import { paintKey, setOwnedPaint } from '../../infrastructure/use-owned-paints';
import {
  setWishlistPaint,
  useWishlistPaints,
} from '../../infrastructure/use-wishlist-paints';
import { formatMessage } from '../../domain/i18n';
import { CatalogStatus } from '../../ui/catalog-status';
import {
  applyStoreToggle,
  EquivalentsDialog,
  PaintDetailDialog,
  paintFinishLabel,
} from '../../ui/equivalents-dialog';
import { paintIdentity, toRecipePaint } from './paint-calculation';
import { FilterBar } from '../../ui/filter-bar';
import { StudioDialog } from '../../ui/studio-dialog';
import type {
  MixOriginNote,
  RecipePaint,
} from '../../domain/color/saved-recipe';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

export function PaintSwatchGrid({
  items,
  owned,
  onToggleOwned,
  wanted,
  onToggleWanted,
  onMix,
  onFindSimilar,
  onEquivalents,
  onSelectPaint,
  onError,
  compact = false,
}: {
  items: readonly CatalogPaint[];
  owned: ReadonlySet<string>;
  onToggleOwned: (paint: CatalogPaint, checked: boolean) => void;
  wanted?: ReadonlySet<string>;
  onToggleWanted?: (paint: CatalogPaint, wanted: boolean) => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onEquivalents?: (paint: CatalogPaint) => void;
  /** Touch/click on the swatch opens paint detail instead of the mixer. */
  onSelectPaint?: (paint: CatalogPaint) => void;
  onError?: (message: string) => void;
  /**
   * Compact catalog rows: "Tenho" is the one visible action and the
   * complements (wishlist, equivalents, nearby, mixer) live in a
   * single menu; meta keeps only code, HEX and special finish, since
   * brand/range already sit in the group heading.
   */
  compact?: boolean;
}) {
  const { t } = useStudioPreferences();
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenu) return;
    function onPointerDown(event: PointerEvent) {
      if (
        !(event.target as HTMLElement | null)?.closest('.paint-row-menu-wrap')
      ) {
        setOpenMenu(null);
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [openMenu]);

  return (
    <ul className={`paint-row-list${compact ? ' is-compact' : ''}`}>
      {items.map((paint) => {
        const key = paintKey(paint);
        const identity = paintIdentity(paint);
        const isOwned = owned.has(key);
        const isWanted = wanted?.has(key) ?? false;
        const meta = formatPaintMeta(paint);
        const finish = classifyPaintFinish(paint);
        const metaLine =
          finish === 'standard'
            ? meta
            : `${meta} · ${paintFinishLabel(t, paint)}`;
        const visibleMeta = compact
          ? [
              paint.code,
              paint.hex.toUpperCase(),
              finish === 'standard' ? '' : paintFinishLabel(t, paint),
            ]
              .filter(Boolean)
              .join(' · ')
          : metaLine;
        return (
          <li key={identity} className="paint-row">
            {onSelectPaint ? (
              <button
                type="button"
                className="paint-row-swatch pg-swatch-fill"
                style={{ background: paint.hex }}
                aria-label={formatMessage(t.colorSearch.paintDetailLabel, {
                  name: paint.name,
                })}
                onClick={() => onSelectPaint(paint)}
              />
            ) : (
              <span
                className="paint-row-swatch pg-swatch-fill"
                style={{ background: paint.hex }}
                aria-hidden="true"
              />
            )}
            <span className="paint-row-body">
              <strong title={paint.name}>{paint.name} ›</strong>
              <small title={metaLine}>{visibleMeta}</small>
            </span>
            <span className="paint-row-actions">
              <button
                type="button"
                className="paint-owned-toggle"
                aria-pressed={isOwned}
                aria-label={formatMessage(t.brandCatalog.ownCheckboxLabel, {
                  name: paint.name,
                  meta,
                })}
                onClick={() => {
                  try {
                    onToggleOwned(paint, !isOwned);
                  } catch {
                    onError?.(t.brandCatalog.storageErrorOwned);
                  }
                }}
              >
                {isOwned && <Check size={16} aria-hidden="true" />}
                {t.brandCatalog.ownLabel}
              </button>
              {compact ? (
                <>
                  {onToggleWanted && (
                    <button
                      type="button"
                      className={`paint-square-action paint-wanted-toggle${isWanted ? ' is-wanted' : ''}`}
                      aria-pressed={isWanted}
                      aria-label={`${isWanted ? t.colorSearch.inBuyListLabel : t.colorSearch.wantBuyLabel}: ${paint.name}`}
                      onClick={() => {
                        try {
                          onToggleWanted(paint, !isWanted);
                        } catch {
                          onError?.(t.brandCatalog.storageErrorWishlist);
                        }
                      }}
                    >
                      {isWanted
                        ? t.colorSearch.inBuyListLabel
                        : t.colorSearch.wantBuyLabel}
                    </button>
                  )}
                  <span
                    className="paint-row-menu-wrap"
                    onKeyDown={(event) => {
                      if (event.key !== 'Escape') return;
                      setOpenMenu(null);
                      event.currentTarget
                        .querySelector<HTMLButtonElement>(
                          '.paint-row-menu-trigger',
                        )
                        ?.focus();
                    }}
                  >
                    <button
                      type="button"
                      className="paint-square-action paint-row-menu-trigger"
                      aria-haspopup="menu"
                      aria-expanded={openMenu === identity}
                      title={`${t.common.moreActions}: ${paint.name}`}
                      aria-label={`${t.common.moreActions}: ${paint.name}`}
                      onClick={() =>
                        setOpenMenu((current) =>
                          current === identity ? null : identity,
                        )
                      }
                    >
                      <Ellipsis size={16} aria-hidden="true" />
                    </button>
                    {openMenu === identity && (
                      <span className="paint-row-menu" role="menu">
                        {onToggleWanted && (
                          <button
                            type="button"
                            role="menuitem"
                            aria-pressed={isWanted}
                            onClick={() => {
                              setOpenMenu(null);
                              try {
                                onToggleWanted(paint, !isWanted);
                              } catch {
                                onError?.(t.brandCatalog.storageErrorWishlist);
                              }
                            }}
                          >
                            <Bookmark size={16} aria-hidden="true" />
                            {isWanted
                              ? t.colorSearch.inBuyListLabel
                              : t.colorSearch.wantBuyLabel}
                          </button>
                        )}
                        {onEquivalents && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenu(null);
                              onEquivalents(paint);
                            }}
                          >
                            <ArrowLeftRight size={16} aria-hidden="true" />
                            {t.brandCatalog.equivalentsShort}
                          </button>
                        )}
                        {onFindSimilar && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenu(null);
                              onFindSimilar(paint.hex, paint.name);
                            }}
                          >
                            <Search size={16} aria-hidden="true" />
                            {t.colorSearch.findNearby}
                          </button>
                        )}
                        {onMix && (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setOpenMenu(null);
                              onMix([toRecipePaint(paint, 1)]);
                            }}
                          >
                            <ArrowUpRight size={16} aria-hidden="true" />
                            {t.colorSearch.openInMixer}
                          </button>
                        )}
                      </span>
                    )}
                  </span>
                </>
              ) : (
                <>
                  {onToggleWanted && (
                    <button
                      type="button"
                      className={`paint-square-action${isWanted ? ' is-wanted' : ''}`}
                      aria-pressed={isWanted}
                      title={`${isWanted ? t.wishlist.inWishlistLabel : t.wishlist.wantBtn}: ${paint.name}`}
                      aria-label={`${isWanted ? t.wishlist.inWishlistLabel : t.wishlist.wantBtn}: ${paint.name}`}
                      onClick={() => {
                        try {
                          onToggleWanted(paint, !isWanted);
                        } catch {
                          onError?.(t.brandCatalog.storageErrorWishlist);
                        }
                      }}
                    >
                      {isWanted
                        ? t.colorSearch.inBuyListLabel
                        : t.colorSearch.wantBuyLabel}
                    </button>
                  )}
                  {onEquivalents && (
                    <button
                      type="button"
                      className="paint-square-action"
                      title={`${t.brandCatalog.equivalentsBtn}: ${paint.name}`}
                      aria-label={`${t.brandCatalog.equivalentsBtn}: ${paint.name}`}
                      onClick={() => onEquivalents(paint)}
                    >
                      <ArrowLeftRight size={16} aria-hidden="true" />
                    </button>
                  )}
                  {onFindSimilar && (
                    <button
                      type="button"
                      className="paint-square-action"
                      title={formatMessage(t.brandCatalog.findSimilarLabel, {
                        name: paint.name,
                      })}
                      aria-label={formatMessage(
                        t.brandCatalog.findSimilarLabel,
                        {
                          name: paint.name,
                        },
                      )}
                      onClick={() => onFindSimilar(paint.hex, paint.name)}
                    >
                      <Search size={16} aria-hidden="true" />
                    </button>
                  )}
                  {onMix && (
                    <button
                      type="button"
                      className="paint-square-action"
                      title={formatMessage(t.brandCatalog.openMixerLabel, {
                        name: paint.name,
                      })}
                      aria-label={formatMessage(t.brandCatalog.openMixerLabel, {
                        name: paint.name,
                      })}
                      onClick={() => onMix([toRecipePaint(paint, 1)])}
                    >
                      <ArrowUpRight size={16} aria-hidden="true" />
                    </button>
                  )}
                </>
              )}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const CATALOG_PAGE = 24;

/**
 * Catalog state rides in the URL (?marca=&linha=&busca=), the same
 * pattern Find colors already uses for ?cor=&modo=, so reload, deep
 * link and back keep the place. Hash routing keeps its query too.
 */
function readCatalogParams(): URLSearchParams {
  const params = new URLSearchParams(location.search);
  const hashQuery = location.hash.split('?')[1];
  if (hashQuery) {
    for (const [key, value] of new URLSearchParams(hashQuery)) {
      if (!params.has(key)) params.set(key, value);
    }
  }
  return params;
}

function groupKey(paint: CatalogPaint): string {
  return `${paint.brand}\u0000${paint.range}`;
}

export function BrandCatalog({
  paints,
  brands,
  owned,
  status,
  retry,
  onMix,
  onFindSimilar,
}: {
  paints: CatalogPaint[];
  brands: readonly string[];
  owned: ReadonlySet<string>;
  status?: string;
  retry?: () => void;
  onMix: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar: (hex: string, name: string) => void;
}) {
  const { t } = useStudioPreferences();
  const wanted = useWishlistPaints();
  const [initialParams] = useState(readCatalogParams);
  const [selectedBrand, setSelectedBrand] = useState(
    () => initialParams.get('marca') ?? '',
  );
  const [selectedRange, setSelectedRange] = useState(
    () => initialParams.get('linha') ?? '',
  );
  const [selectedFinish, setSelectedFinish] = useState<'' | PaintFinish>('');
  const [query, setQuery] = useState(() => initialParams.get('busca') ?? '');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [limit, setLimit] = useState(CATALOG_PAGE);
  const [storageError, setStorageError] = useState('');
  const [equivPaint, setEquivPaint] = useState<CatalogPaint>();
  const equivDialog = useRef<HTMLDialogElement>(null);
  const [detailPaint, setDetailPaint] = useState<CatalogPaint>();
  const detailDialog = useRef<HTMLDialogElement>(null);
  const filtersDialog = useRef<HTMLDialogElement>(null);

  // A stale deep link (renamed brand/range) falls back to browsing
  // instead of an empty list with no way back.
  const brandValue =
    selectedBrand && brands.length && !brands.includes(selectedBrand)
      ? ''
      : selectedBrand;
  const rangeValue =
    selectedRange &&
    paints.length &&
    !paints.some(
      (paint) =>
        paint.range === selectedRange &&
        (!brandValue || paint.brand === brandValue),
    )
      ? ''
      : selectedRange;

  // Keep the URL in sync only while this is the visible route; the
  // catalog stays mounted (hidden) behind the other modes and must
  // never clobber their ?cor= state.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const path = location.hash.startsWith('#/')
        ? location.hash.slice(1).split('?')[0]
        : location.pathname;
      if (path !== '/encontrar-cores/marcas') return;
      const params = new URLSearchParams();
      if (brandValue) params.set('marca', brandValue);
      if (rangeValue) params.set('linha', rangeValue);
      if (query.trim()) params.set('busca', query.trim());
      const suffix = params.size ? `?${params}` : '';
      const url = location.hash.startsWith('#/')
        ? `#/encontrar-cores/marcas${suffix}`
        : `/encontrar-cores/marcas${suffix}`;
      if (`${location.pathname}${location.search}${location.hash}` !== url) {
        history.replaceState(history.state, '', url);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [brandValue, rangeValue, query]);

  const brandSummaries = useMemo(() => {
    const map = new Map<string, CatalogPaint[]>();
    for (const paint of paints) {
      const list = map.get(paint.brand) ?? [];
      list.push(paint);
      map.set(paint.brand, list);
    }
    return brands.map((brand) => {
      const list = map.get(brand) ?? [];
      const sampleCount = Math.min(5, list.length);
      const step = sampleCount > 1 ? (list.length - 1) / (sampleCount - 1) : 1;
      const previewHexes = Array.from({ length: sampleCount }, (_, index) => {
        const item = list[Math.round(index * step)];
        return item?.hex ?? '#808080';
      });
      return {
        brand,
        count: list.length,
        previewHexes,
        ranges: [...new Set(list.map((paint) => paint.range).filter(Boolean))],
      };
    }).sort((a, b) => b.count - a.count);
  }, [paints, brands]);

  // Facet base: search + finish + owned. Brand/range counts come from
  // this base so each level shows where it leads before the click.
  const facetBase = useMemo(() => {
    const searched = query.trim()
      ? searchCatalog(paints, query, Number.POSITIVE_INFINITY)
      : paints;
    const seenKeys = new Set<string>();
    const next: CatalogPaint[] = [];
    for (const paint of searched) {
      if (
        (selectedFinish && classifyPaintFinish(paint) !== selectedFinish) ||
        (onlyOwned && !owned.has(paintKey(paint)))
      ) {
        continue;
      }
      const key = paintKey(paint);
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      next.push(paint);
    }
    return next;
  }, [paints, query, selectedFinish, onlyOwned, owned]);

  const brandCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const paint of facetBase) {
      counts.set(paint.brand, (counts.get(paint.brand) ?? 0) + 1);
    }
    return counts;
  }, [facetBase]);

  const rangeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const paint of facetBase) {
      if (brandValue && paint.brand !== brandValue) continue;
      if (!paint.range) continue;
      counts.set(paint.range, (counts.get(paint.range) ?? 0) + 1);
    }
    return counts;
  }, [facetBase, brandValue]);

  const ranges = useMemo(
    () => [...rangeCounts.keys()].sort((a, b) => a.localeCompare(b)),
    [rangeCounts],
  );

  const filtered = useMemo(() => {
    const scoped = facetBase.filter(
      (paint) =>
        (!brandValue || paint.brand === brandValue) &&
        (!rangeValue || paint.range === rangeValue),
    );
    // Browsing reads by line, then name; search keeps relevance order
    // inside each line group.
    if (query.trim()) return scoped;
    return [...scoped].sort(
      (a, b) =>
        a.brand.localeCompare(b.brand) ||
        a.range.localeCompare(b.range) ||
        a.name.localeCompare(b.name),
    );
  }, [facetBase, brandValue, rangeValue, query]);

  const visible = filtered.slice(0, limit);

  const visibleGroups = useMemo(() => {
    const totals = new Map<string, number>();
    for (const paint of filtered) {
      totals.set(groupKey(paint), (totals.get(groupKey(paint)) ?? 0) + 1);
    }
    const groups: {
      key: string;
      title: string;
      total: number;
      items: CatalogPaint[];
    }[] = [];
    const byKey = new Map<string, (typeof groups)[number]>();
    for (const paint of visible) {
      const key = groupKey(paint);
      let group = byKey.get(key);
      if (!group) {
        group = {
          key,
          title: brandValue
            ? paint.range || paint.brand
            : paint.range
              ? `${paint.brand} · ${paint.range}`
              : paint.brand,
          total: totals.get(key) ?? 0,
          items: [],
        };
        byKey.set(key, group);
        groups.push(group);
      }
      group.items.push(paint);
    }
    return groups;
  }, [filtered, visible, brandValue]);

  function handleBrandSelect(next: string) {
    setSelectedBrand(next);
    setSelectedRange('');
    setLimit(CATALOG_PAGE);
  }

  const browsingBrands =
    !query.trim() &&
    !brandValue &&
    !rangeValue &&
    !selectedFinish &&
    !onlyOwned;
  const complementCount = (selectedFinish ? 1 : 0) + (onlyOwned ? 1 : 0);

  function openFilters() {
    filtersDialog.current?.showModal();
    requestAnimationFrame(() => {
      filtersDialog.current
        ?.querySelector<HTMLElement>('select, input, button')
        ?.focus();
    });
  }

  return (
    <section className="tool-surface brand-catalog-section">
      <div className="catalog-toolbar">
        <div className="color-search-first catalog-search-row">
          <FilterBar
            as="div"
            variant="inline"
            ariaLabel={t.brandCatalog.title}
            search={{
              id: 'brand-catalog-search',
              label: t.colorSearch.nameSearchLabel,
              ariaLabel: t.brandCatalog.filterPlaceholder,
              placeholder: t.brandCatalog.filterPlaceholder,
              value: query,
              onChange: (value) => {
                setQuery(value);
                setLimit(CATALOG_PAGE);
              },
              onClear: () => setQuery(''),
            }}
          />
        </div>
        {browsingBrands ? (
          <div className="pg-button-group catalog-filter-actions">
            <button
              type="button"
              className="tool-secondary"
              aria-haspopup="dialog"
              onClick={openFilters}
            >
              {t.brandCatalog.finishLabel}
            </button>
            <button
              type="button"
              className="tool-secondary"
              aria-pressed={onlyOwned}
              onClick={() => {
                setOnlyOwned((value) => !value);
                setLimit(CATALOG_PAGE);
              }}
            >
              {t.colorSearch.onlyOwned}
            </button>
          </div>
        ) : (
          <div className="catalog-filter-row">
            <button
              type="button"
              className="tool-secondary color-filters-toggle"
              aria-haspopup="dialog"
              onClick={openFilters}
            >
              <SlidersHorizontal size={15} aria-hidden="true" />
              {t.colorSearch.activeFilters}
              {complementCount > 0 ? ` (${complementCount})` : ''}
            </button>
            {(rangeValue || selectedFinish || onlyOwned) && (
              <span className="muted">
                {[
                  rangeValue,
                  selectedFinish
                    ? t.brandCatalog.finishes[selectedFinish]
                    : '',
                  onlyOwned ? t.colorSearch.onlyOwned : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
          </div>
        )}
      </div>

      <CatalogStatus status={status} retry={retry} />
      {storageError && (
        <p className="studio-alert" role="alert">
          {storageError}
        </p>
      )}

      {browsingBrands ? (
        <>
          <p className="muted catalog-count-line">
            {brandSummaries.length} {t.colorSearch.catalogsPlural} ·{' '}
            {paints.length}{' '}
            {paints.length === 1
              ? t.common.paintSingular
              : t.common.paintsPlural}
          </p>
          <ul className="brand-row-list">
            {brandSummaries.map(({ brand, count, ranges: brandRanges }) => (
              <li key={brand}>
                <button
                  type="button"
                  className="brand-row"
                  onClick={() => handleBrandSelect(brand)}
                >
                  <strong>{brand} ›</strong>
                  <span className="brand-row-count">
                    {count}{' '}
                    {count === 1
                      ? t.common.paintSingular
                      : t.common.paintsPlural}
                    {brandRanges.length
                      ? ` · ${brandRanges.slice(0, 3).join(', ')}`
                      : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className="color-results-head">
            <h2>{brandValue || t.brandCatalog.allBrands}</h2>
            <span className="color-results-count">
              {filtered.length}{' '}
              {filtered.length === 1
                ? t.common.paintSingular
                : t.common.paintsPlural}
            </span>
          </div>
          {!status && filtered.length === 0 ? (
            <div className="inventory-empty-box">
              <p className="muted">
                {onlyOwned
                  ? t.brandCatalog.emptyOwned
                  : t.brandCatalog.emptySearch}
              </p>
              <button
                type="button"
                className="tool-secondary"
                onClick={() => {
                  setQuery('');
                  setSelectedBrand('');
                  setSelectedRange('');
                  setSelectedFinish('');
                  setOnlyOwned(false);
                  setLimit(CATALOG_PAGE);
                }}
              >
                {t.common.clearFilters}
              </button>
            </div>
          ) : (
            <>
              {visibleGroups.map((group) => (
                <section
                  key={group.key}
                  className="catalog-range-group"
                  aria-label={group.title}
                >
                  <div className="catalog-range-head">
                    <h3>{group.title}</h3>
                    <span className="color-results-count">
                      {group.total}{' '}
                      {group.total === 1
                        ? t.common.paintSingular
                        : t.common.paintsPlural}
                    </span>
                  </div>
                  <PaintSwatchGrid
                    compact
                    items={group.items}
                    owned={owned}
                    wanted={wanted}
                    onToggleOwned={(paint, checked) => {
                      setStorageError('');
                      applyStoreToggle(
                        setOwnedPaint,
                        paint,
                        checked,
                        setStorageError,
                        t.colorSearch.storeError,
                      );
                    }}
                    onToggleWanted={(paint, nextWanted) => {
                      setStorageError('');
                      applyStoreToggle(
                        setWishlistPaint,
                        paint,
                        nextWanted,
                        setStorageError,
                        t.colorSearch.storeError,
                      );
                    }}
                    onSelectPaint={(paint) => {
                      setDetailPaint(paint);
                      detailDialog.current?.showModal();
                    }}
                    onMix={onMix}
                    onFindSimilar={onFindSimilar}
                    onEquivalents={(paint) => {
                      setEquivPaint(paint);
                      equivDialog.current?.showModal();
                    }}
                    onError={setStorageError}
                  />
                </section>
              ))}
              {filtered.length > visible.length && (
                <div className="brand-catalog-more">
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={() =>
                      setLimit((current) => current + CATALOG_PAGE)
                    }
                  >
                    {formatMessage(t.brandCatalog.loadMoreBtn, {
                      shown: visible.length,
                      total: filtered.length,
                    })}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      <StudioDialog
        dialogRef={filtersDialog}
        title={t.colorSearch.activeFilters}
      >
        <div className="color-filters-dialog">
          <FilterBar
            as="div"
            variant="inline"
            ariaLabel={t.colorSearch.activeFilters}
            selects={[
              {
                label: t.colorSearch.brandLabel,
                value: brandValue,
                emptyLabel: `${t.brandCatalog.allBrands} · ${facetBase.length}`,
                options: brands.map((brand) => ({
                  value: brand,
                  label: `${brand} · ${brandCounts.get(brand) ?? 0}`,
                })),
                onChange: handleBrandSelect,
              },
              ...(ranges.length > 1
                ? [
                    {
                      label: t.brandCatalog.lineLabel,
                      value: rangeValue,
                      emptyLabel: `${t.brandCatalog.allLines} · ${
                        brandValue
                          ? (brandCounts.get(brandValue) ?? 0)
                          : facetBase.length
                      }`,
                      options: ranges.map((range) => ({
                        value: range,
                        label: `${range} · ${rangeCounts.get(range) ?? 0}`,
                      })),
                      onChange: (value: string) => {
                        setSelectedRange(value);
                        setLimit(CATALOG_PAGE);
                      },
                    },
                  ]
                : []),
              {
                label: t.brandCatalog.finishLabel,
                value: selectedFinish,
                emptyLabel: t.brandCatalog.allFinishes,
                options: paintFinishOrder.map((finish) => ({
                  value: finish,
                  label: t.brandCatalog.finishes[finish],
                })),
                onChange: (value: string) => {
                  setSelectedFinish(value as '' | PaintFinish);
                  setLimit(CATALOG_PAGE);
                },
              },
            ]}
            toggles={[
              {
                label: `${t.brandCatalog.onlyStock} (${owned.size})`,
                checked: onlyOwned,
                onChange: (checked) => {
                  setOnlyOwned(checked);
                  setLimit(CATALOG_PAGE);
                },
              },
            ]}
          />
          <div className="studio-dialog-actions">
            {complementCount > 0 && (
              <button
                type="button"
                className="tool-secondary"
                onClick={(event) => {
                  setSelectedFinish('');
                  setOnlyOwned(false);
                  setLimit(CATALOG_PAGE);
                  // The button unmounts once cleared; keep focus in
                  // the dialog on the first filter.
                  const dialog = event.currentTarget.closest('dialog');
                  requestAnimationFrame(() => {
                    dialog?.querySelector<HTMLElement>('select')?.focus();
                  });
                }}
              >
                {t.common.clearFilters}
              </button>
            )}
            <button
              type="button"
              className="tool-primary"
              onClick={() => filtersDialog.current?.close()}
            >
              {t.common.close}
            </button>
          </div>
        </div>
      </StudioDialog>

      <EquivalentsDialog
        dialogRef={equivDialog}
        paint={equivPaint}
        paints={paints}
        onClose={() => setEquivPaint(undefined)}
        onMix={onMix}
        onFindSimilar={onFindSimilar}
        onError={setStorageError}
      />
      <PaintDetailDialog
        dialogRef={detailDialog}
        paint={detailPaint}
        onClose={() => setDetailPaint(undefined)}
        onMix={onMix}
        onFindSimilar={onFindSimilar}
        onEquivalents={(paint) => {
          setEquivPaint(paint);
          equivDialog.current?.showModal();
        }}
        onError={setStorageError}
      />
    </section>
  );
}
