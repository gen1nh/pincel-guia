import { useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  Search,
  Sparkles,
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
}) {
  const { t } = useStudioPreferences();
  return (
    <ul className="brand-swatch-grid">
      {items.map((paint) => {
        const key = paintKey(paint);
        const identity = paintIdentity(paint);
        const isOwned = owned.has(key);
        const isWanted = wanted?.has(key) ?? false;
        const meta = formatPaintMeta(paint);
        const finish = classifyPaintFinish(paint);
        return (
          <li key={identity} className="paint-square-card">
            {onSelectPaint ? (
              <button
                type="button"
                className="paint-square-swatch paint-square-swatch-btn"
                style={{ background: paint.hex }}
                aria-label={formatMessage(t.colorSearch.paintDetailLabel, {
                  name: paint.name,
                })}
                onClick={() => onSelectPaint(paint)}
              >
                <span className="paint-square-hex" aria-hidden="true">
                  {paint.hex.toUpperCase()}
                </span>
                {finish !== 'standard' && (
                  <span className="paint-finish-pill" aria-hidden="true">
                    {paintFinishLabel(t, paint)}
                  </span>
                )}
              </button>
            ) : (
              <div
                className="paint-square-swatch"
                style={{ background: paint.hex }}
                aria-hidden="true"
              >
                <span className="paint-square-hex">
                  {paint.hex.toUpperCase()}
                </span>
                {finish !== 'standard' && (
                  <span className="paint-finish-pill">
                    {paintFinishLabel(t, paint)}
                  </span>
                )}
              </div>
            )}
            <div className="paint-square-body">
              <strong title={paint.name}>{paint.name}</strong>
              <small title={meta}>{meta}</small>
            </div>
            <div className="paint-square-footer">
              <label className="paint-square-owned">
                <input
                  type="checkbox"
                  aria-label={formatMessage(t.brandCatalog.ownCheckboxLabel, {
                    name: paint.name,
                    meta,
                  })}
                  checked={isOwned}
                  onChange={(event) => {
                    try {
                      onToggleOwned(paint, event.target.checked);
                    } catch {
                      onError?.(t.brandCatalog.storageErrorOwned);
                    }
                  }}
                />
                <span>
                  {isOwned
                    ? t.brandCatalog.inStockLabel
                    : t.brandCatalog.ownLabel}
                </span>
              </label>
              <div className="paint-square-actions">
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
                    <Bookmark size={14} aria-hidden="true" />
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
                    <ArrowLeftRight size={14} aria-hidden="true" />
                  </button>
                )}
                {onFindSimilar && (
                  <button
                    type="button"
                    className="paint-square-action"
                    title={formatMessage(t.brandCatalog.findSimilarLabel, {
                      name: paint.name,
                    })}
                    aria-label={formatMessage(t.brandCatalog.findSimilarLabel, {
                      name: paint.name,
                    })}
                    onClick={() => onFindSimilar(paint.hex, paint.name)}
                  >
                    <Search size={14} aria-hidden="true" />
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
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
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
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedRange, setSelectedRange] = useState('');
  const [selectedFinish, setSelectedFinish] = useState<'' | PaintFinish>('');
  const [query, setQuery] = useState('');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [limit, setLimit] = useState(48);
  const [storageError, setStorageError] = useState('');
  const [equivPaint, setEquivPaint] = useState<CatalogPaint>();
  const equivDialog = useRef<HTMLDialogElement>(null);
  const [detailPaint, setDetailPaint] = useState<CatalogPaint>();
  const detailDialog = useRef<HTMLDialogElement>(null);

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
      };
    });
  }, [paints, brands]);

  const ranges = useMemo(
    () =>
      [
        ...new Set(
          paints
            .filter((paint) => !selectedBrand || paint.brand === selectedBrand)
            .map((paint) => paint.range)
            .filter(Boolean),
        ),
      ].sort(),
    [paints, selectedBrand],
  );

  const filtered = useMemo(() => {
    const searched = query.trim()
      ? searchCatalog(paints, query, Number.POSITIVE_INFINITY)
      : paints;
    const seenKeys = new Set<string>();
    const next: CatalogPaint[] = [];
    for (const paint of searched) {
      if (
        (selectedBrand && paint.brand !== selectedBrand) ||
        (selectedRange && paint.range !== selectedRange) ||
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
  }, [
    paints,
    query,
    selectedBrand,
    selectedRange,
    selectedFinish,
    onlyOwned,
    owned,
  ]);

  const visible = filtered.slice(0, limit);

  function handleBrandSelect(next: string) {
    setSelectedBrand(next);
    setSelectedRange('');
    setLimit(48);
  }

  return (
    <div className="brand-workbench">
      {brandSummaries.length > 0 && (
        <aside
          className="tool-surface brand-rail"
          aria-label={t.brandCatalog.allBrands}
        >
          <div className="studio-card-head">
            <h2>{t.colorSearch.brandLabel}</h2>
            <span className="studio-tag-pill is-neutral">
              {brandSummaries.length}
            </span>
          </div>
          <div
            className="brand-rail-list"
            role="group"
            aria-label={t.brandCatalog.allBrands}
          >
            <button
              type="button"
              className="brand-summary-card"
              aria-pressed={selectedBrand === ''}
              onClick={() => handleBrandSelect('')}
            >
              <div className="brand-summary-head">
                <strong>{t.brandCatalog.allBrands}</strong>
                <span>{paints.length}</span>
              </div>
              <div className="brand-summary-dots" aria-hidden="true">
                {['#ff6b4a', '#d4933b', '#1f6f58', '#7295da', '#953033'].map(
                  (hex) => (
                    <span key={hex} style={{ background: hex }} />
                  ),
                )}
              </div>
            </button>
            {brandSummaries.map(({ brand, count, previewHexes }) => (
              <button
                key={brand}
                type="button"
                className="brand-summary-card"
                aria-pressed={selectedBrand === brand}
                onClick={() =>
                  handleBrandSelect(selectedBrand === brand ? '' : brand)
                }
              >
                <div className="brand-summary-head">
                  <strong>{brand}</strong>
                  <span>{count}</span>
                </div>
                <div className="brand-summary-dots" aria-hidden="true">
                  {previewHexes.map((hex, index) => (
                    <span
                      key={`${brand}-${index}`}
                      style={{ background: hex }}
                    />
                  ))}
                </div>
              </button>
            ))}
          </div>
        </aside>
      )}

      <section className="tool-surface brand-catalog-section">
        <div className="color-results-head">
          <h2>{selectedBrand || t.brandCatalog.allBrands}</h2>
          <small className="color-results-count">
            {filtered.length}{' '}
            {filtered.length === 1
              ? t.common.paintSingular
              : t.common.paintsPlural}
          </small>
        </div>

        <FilterBar
          as="div"
          variant="inline"
          ariaLabel={t.brandCatalog.title}
          search={{
            ariaLabel: t.brandCatalog.filterPlaceholder,
            placeholder: t.brandCatalog.filterPlaceholder,
            value: query,
            onChange: (value) => {
              setQuery(value);
              setLimit(48);
            },
            onClear: () => setQuery(''),
          }}
          selects={[
            ...(ranges.length > 1
              ? [
                  {
                    label: t.brandCatalog.lineLabel,
                    value: selectedRange,
                    emptyLabel: t.brandCatalog.allLines,
                    options: ranges,
                    onChange: (value: string) => {
                      setSelectedRange(value);
                      setLimit(48);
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
                setLimit(48);
              },
            },
          ]}
          toggles={[
            {
              label: `${t.brandCatalog.onlyStock} (${owned.size})`,
              checked: onlyOwned,
              onChange: (checked) => {
                setOnlyOwned(checked);
                setLimit(48);
              },
            },
          ]}
          onReset={
            query ||
            selectedBrand ||
            selectedRange ||
            selectedFinish ||
            onlyOwned
              ? () => {
                  setQuery('');
                  setSelectedBrand('');
                  setSelectedRange('');
                  setSelectedFinish('');
                  setOnlyOwned(false);
                  setLimit(48);
                }
              : undefined
          }
        />

        <CatalogStatus status={status} retry={retry} />
        {storageError && (
          <p className="studio-alert" role="alert">
            {storageError}
          </p>
        )}

        {!status && filtered.length === 0 ? (
          <div className="inventory-empty-box">
            <p className="muted">
              {onlyOwned
                ? t.brandCatalog.emptyOwned
                : t.brandCatalog.emptySearch}
            </p>
          </div>
        ) : (
          <>
            <PaintSwatchGrid
              items={visible}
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
            {filtered.length > visible.length && (
              <div className="brand-catalog-more">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => setLimit((current) => current + 48)}
                >
                  <Sparkles size={15} aria-hidden="true" />{' '}
                  {t.brandCatalog.showMorePrefix} (
                  {filtered.length - visible.length}{' '}
                  {t.brandCatalog.remainingSuffix})
                </button>
              </div>
            )}
          </>
        )}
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
    </div>
  );
}
