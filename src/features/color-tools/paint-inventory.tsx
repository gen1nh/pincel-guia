import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Camera,
  Copy,
  Download,
  Palette,
  Sparkles,
} from 'lucide-react';
import {
  searchCatalog,
  type CatalogPaint,
} from '../../domain/color/catalog';
import {
  classifyPaintFinish,
  paintFinishOrder,
  type PaintFinish,
} from '../../domain/color/finish';
import { IMAGE_LIMITS } from '../../domain/site-config';
import {
  copyTextToClipboard,
  downloadBlob,
  downscaleImageFile,
  loadSamplePhotoFile,
} from '../../infrastructure/file-io';
import { CatalogStatus } from '../../ui/catalog-status';
import { StudioLoader } from '../../ui/studio-loader';
import {
  paintKey,
  setOwnedPaint,
  useOwnedPaints,
} from '../../infrastructure/use-owned-paints';
import { formatMessage } from '../../domain/i18n';
import { addPaintsToBudgetDraft } from '../../infrastructure/material-cost-draft-store';
import {
  formatWishlistExportText,
  setWishlistPaint,
  useWishlistPaints,
} from '../../infrastructure/use-wishlist-paints';
import { useStudioNotice } from '../../ui/studio-notice';
import { FilterBar } from '../../ui/filter-bar';
import type { MixOriginNote, RecipePaint } from '../../domain/color/saved-recipe';
import { PaintSwatchGrid } from './brand-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

function normalizeOcrInput(file: File): Promise<Blob | File> {
  return downscaleImageFile(file, 1600, IMAGE_LIMITS.maxBytes);
}

export function PaintInventory({
  paints,
  brands,
  status,
  retry,
  onMix,
  onFindSimilar,
  onEquivalents,
  onExtractImage,
  onOpenColorPicker,
  onOpenBudget,
}: {
  paints: CatalogPaint[];
  brands: readonly string[];
  status?: string;
  retry?: () => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onEquivalents?: (paint: CatalogPaint) => void;
  onExtractImage?: () => void;
  onOpenColorPicker?: () => void;
  onOpenBudget?: () => void;
}) {
  const { t } = useStudioPreferences();
  const notify = useStudioNotice();
  const ids = useOwnedPaints();
  const wantedIds = useWishlistPaints();
  const [listMode, setListMode] = useState<'owned' | 'wishlist'>(() =>
    new URLSearchParams(location.search).get('lista') === 'quero-comprar'
      ? 'wishlist'
      : 'owned',
  );
  useEffect(() => {
    function syncListFromUrl() {
      if (!location.pathname.endsWith('/minhas-tintas')) return;
      setListMode(
        new URLSearchParams(location.search).get('lista') ===
          'quero-comprar'
          ? 'wishlist'
          : 'owned',
      );
    }
    window.addEventListener('studio-navigate', syncListFromUrl);
    window.addEventListener('popstate', syncListFromUrl);
    return () => {
      window.removeEventListener('studio-navigate', syncListFromUrl);
      window.removeEventListener('popstate', syncListFromUrl);
    };
  }, []);
  const filterRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedRange, setSelectedRange] = useState('');
  const [selectedFinish, setSelectedFinish] = useState<'' | PaintFinish>('');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [limit, setLimit] = useState(48);
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState('');

  const brandSummaries = useMemo(() => {
    const map = new Map<string, CatalogPaint[]>();
    for (const paint of paints) {
      const list = map.get(paint.brand) ?? [];
      list.push(paint);
      map.set(paint.brand, list);
    }
    return brands.map((brand) => ({
      brand,
      count: (map.get(brand) ?? []).length,
    }));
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

  const wishlistItems = useMemo(
    () => paints.filter((paint) => wantedIds.has(paintKey(paint))),
    [paints, wantedIds],
  );
  const ownedItems = useMemo(
    () => paints.filter((paint) => ids.has(paintKey(paint))),
    [paints, ids],
  );
  const activeShelf = listMode === 'wishlist' ? wishlistItems : ownedItems;

  const filteredCatalog = useMemo(() => {
    const source = listMode === 'wishlist' ? wishlistItems : paints;
    const searched = query.trim()
      ? searchCatalog(source, query, Number.POSITIVE_INFINITY)
      : source;
    const seenKeys = new Set<string>();
    const next: CatalogPaint[] = [];
    for (const paint of searched) {
      if (
        (selectedBrand && paint.brand !== selectedBrand) ||
        (selectedRange && paint.range !== selectedRange) ||
        (selectedFinish && classifyPaintFinish(paint) !== selectedFinish) ||
        (listMode === 'owned' && onlyOwned && !ids.has(paintKey(paint)))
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
    listMode,
    wishlistItems,
    paints,
    query,
    selectedBrand,
    selectedRange,
    selectedFinish,
    onlyOwned,
    ids,
  ]);

  const hasFilters = Boolean(
    query.trim() || selectedBrand || selectedRange || selectedFinish || onlyOwned,
  );
  const showOwnedShelfTop =
    listMode === 'owned' && ownedItems.length > 0 && !hasFilters;
  const catalogGridItems = showOwnedShelfTop
    ? filteredCatalog.filter((paint) => !ids.has(paintKey(paint)))
    : filteredCatalog;
  const visibleCatalog = catalogGridItems.slice(0, limit);

  function handleBrandSelect(next: string) {
    setSelectedBrand(next);
    setSelectedRange('');
    setLimit(48);
  }

  async function readLabel(file: File) {
    setReading(true);
    setMessage('');
    try {
      const input = await normalizeOcrInput(file);
      const [{ createWorker }, { default: workerPath }, { default: corePath }] =
        await Promise.all([
          import('tesseract.js'),
          import('tesseract.js/dist/worker.min.js?url'),
          import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
        ]);
      const worker = await createWorker('eng', 1, {
        workerPath,
        corePath: new URL(corePath, location.origin).href,
        langPath: new URL('/ocr', location.origin).href,
        workerBlobURL: false,
      });
      try {
        const result = await worker.recognize(input);
        const lines = result.data.text
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
        const tokens = lines
          .flatMap((line) => line.split(/[\s,;:/|]+/))
          .map((token) => token.trim())
          .filter((token) => token.length >= 2);
        const candidate =
          lines.find(
            (line) => /\d/.test(line) && searchCatalog(paints, line).length,
          ) ??
          tokens.find(
            (token) => /\d/.test(token) && searchCatalog(paints, token).length,
          ) ??
          lines.find(
            (line) => line.length >= 3 && searchCatalog(paints, line).length,
          ) ??
          tokens.find(
            (token) => token.length >= 4 && searchCatalog(paints, token).length,
          );
        if (candidate) setQuery(candidate);
        setMessage(
          candidate
            ? `Texto lido: "${candidate}". Confira a tinta abaixo ou ajuste a busca.`
            : 'Nenhum texto legível encontrado neste rótulo. Tente outra foto com mais foco e luz.',
        );
      } finally {
        await worker.terminate();
      }
    } catch (error) {
      setMessage(
        error instanceof RangeError
          ? error.message
          : 'Não foi possível ler esta imagem. Use PNG, JPEG ou WebP legível ou busque manualmente.',
      );
    } finally {
      setReading(false);
    }
  }

  return (
    <div className="inventory-workbench">
      <section className="tool-surface inventory-stage">
        <div className="color-results-head">
          <div
            className="tool-modes inventory-tabs"
            role="group"
            aria-label={t.inventory.title}
          >
            <button
              type="button"
              aria-pressed={listMode === 'owned'}
              onClick={() => {
                setListMode('owned');
                setQuery('');
                setLimit(48);
              }}
            >
              {t.wishlist.tabOwned} ({ids.size})
            </button>
            <button
              type="button"
              aria-pressed={listMode === 'wishlist'}
              onClick={() => {
                setListMode('wishlist');
                setQuery('');
                setLimit(48);
              }}
            >
              {t.wishlist.tabWishlist} ({wantedIds.size})
            </button>
          </div>
          {listMode === 'owned' && (
            <div className="inventory-scan-actions">
              <label className="image-upload is-loaded tool-compact inventory-upload">
                <span className="image-upload-badge" aria-hidden="true">
                  <Camera size={15} />
                </span>
                <strong>
                  {reading ? t.inventory.readingLabel : t.inventory.readLabel}
                </strong>
                <input
                  type="file"
                  accept="image/*"
                  disabled={reading}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    if (file) void readLabel(file);
                    event.currentTarget.value = '';
                  }}
                />
              </label>
              <button
                type="button"
                className="tool-secondary tool-compact"
                disabled={reading}
                onClick={() => {
                  void loadSamplePhotoFile(
                    '/artwork/laboratorio/mistura.webp',
                    'frascos-exemplo.webp',
                  )
                    .then(readLabel)
                    .catch(() => setMessage(t.inventory.samplePhotoError));
                }}
              >
                <Sparkles size={14} aria-hidden="true" />{' '}
                {t.common.trySamplePhoto}
              </button>
            </div>
          )}
        </div>

        {listMode === 'owned' && !reading && !message && (
          <small className="muted">{t.inventory.privacyBeforeUpload}</small>
        )}

        <div ref={filterRef} className="inventory-filter-block">
          <FilterBar
            as="div"
            variant="inline"
            ariaLabel={t.inventory.searchLabel}
            resetLabel={t.common.clearFilters}
            search={{
              ariaLabel: t.inventory.searchLabel,
              placeholder: t.inventory.searchPlaceholder,
              value: query,
              onChange: (value) => {
                setQuery(value);
                setLimit(48);
              },
              onClear: () => {
                setQuery('');
                setLimit(48);
              },
            }}
            selects={[
              {
                label: t.colorSearch.brandLabel,
                value: selectedBrand,
                emptyLabel: t.brandCatalog.allBrands,
                options: brands,
                onChange: handleBrandSelect,
              },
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
            toggles={
              listMode === 'owned'
                ? [
                    {
                      label: `${t.brandCatalog.onlyStock} (${ids.size})`,
                      checked: onlyOwned,
                      onChange: (checked) => {
                        setOnlyOwned(checked);
                        setLimit(48);
                      },
                    },
                  ]
                : []
            }
            onReset={
              hasFilters
                ? () => {
                    setQuery('');
                    setSelectedBrand('');
                    setSelectedRange('');
                    setSelectedFinish('');
                    setOnlyOwned(false);
                    setLimit(48);
                    filterRef.current
                      ?.querySelector<HTMLSelectElement>('select')
                      ?.focus();
                  }
                : undefined
            }
          />
        </div>

        {brandSummaries.length > 0 && listMode === 'owned' && (
          <div
            className="inventory-brand-pills"
            role="group"
            aria-label={t.brandCatalog.allBrands}
          >
            <button
              type="button"
              className="studio-filter-pill"
              aria-pressed={selectedBrand === ''}
              onClick={() => handleBrandSelect('')}
            >
              {t.brandCatalog.allBrands} ({paints.length})
            </button>
            {brandSummaries.map(({ brand, count }) => (
              <button
                key={brand}
                type="button"
                className="studio-filter-pill"
                aria-pressed={selectedBrand === brand}
                onClick={() =>
                  handleBrandSelect(selectedBrand === brand ? '' : brand)
                }
              >
                {brand} ({count})
              </button>
            ))}
          </div>
        )}

        {reading && <StudioLoader label={t.inventory.readingStatus} />}
        {!reading && message && <p role="status">{message}</p>}
        <CatalogStatus status={status} retry={retry} />

        {showOwnedShelfTop && (
          <div className="inventory-section-block">
            <div className="color-results-head">
              <h3>{t.wishlist.tabOwned}</h3>
              <small className="color-results-count">
                {ownedItems.length}{' '}
                {ownedItems.length === 1
                  ? t.common.paintSingular
                  : t.common.paintsPlural}
              </small>
            </div>
            <PaintSwatchGrid
              items={ownedItems}
              owned={ids}
              wanted={wantedIds}
              onToggleOwned={(paint, checked) => {
                setOwnedPaint(paint, checked);
                setMessage('');
              }}
              onToggleWanted={(paint, wanted) => {
                setWishlistPaint(paint, wanted);
                setMessage('');
              }}
              onEquivalents={onEquivalents}
              onMix={onMix}
              onFindSimilar={onFindSimilar}
              onError={setMessage}
            />
          </div>
        )}

        {!status && !filteredCatalog.length && (
          <div className="inventory-empty-box">
            <p className="muted">
              {hasFilters
                ? t.inventory.emptySearch
                : listMode === 'wishlist'
                  ? t.wishlist.emptyWishlist
                  : t.inventory.emptyOwned}
            </p>
            {hasFilters && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={() => {
                  setQuery('');
                  setSelectedBrand('');
                  setSelectedRange('');
                  setSelectedFinish('');
                  setOnlyOwned(false);
                }}
              >
                {t.common.clearFilters}
              </button>
            )}
          </div>
        )}

        {catalogGridItems.length > 0 && (
          <div className="inventory-section-block">
            <div className="color-results-head">
              <h3>
                {selectedBrand ||
                  (listMode === 'wishlist'
                    ? t.wishlist.tabWishlist
                    : t.brandCatalog.allBrands)}
              </h3>
              <small className="color-results-count">
                {catalogGridItems.length}{' '}
                {catalogGridItems.length === 1
                  ? t.common.paintSingular
                  : t.common.paintsPlural}
              </small>
            </div>
            <PaintSwatchGrid
              items={visibleCatalog}
              owned={ids}
              wanted={wantedIds}
              onToggleOwned={(paint, checked) => {
                setOwnedPaint(paint, checked);
                setMessage('');
              }}
              onToggleWanted={(paint, wanted) => {
                setWishlistPaint(paint, wanted);
                setMessage('');
              }}
              onEquivalents={onEquivalents}
              onMix={onMix}
              onFindSimilar={onFindSimilar}
              onError={setMessage}
            />
            {catalogGridItems.length > visibleCatalog.length && (
              <div className="brand-catalog-more">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => setLimit((current) => current + 48)}
                >
                  {formatMessage(t.brandCatalog.loadMoreBtn, {
                    shown: visibleCatalog.length,
                    total: catalogGridItems.length,
                  })}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <aside
        className="tool-surface inventory-bench-rail"
        aria-label={t.inventory.title}
      >
        <div className="studio-card-head">
          <h2>
            {listMode === 'wishlist'
              ? t.wishlist.tabWishlist
              : t.inventory.title}
          </h2>
          <span className="studio-tag-pill is-neutral">
            {activeShelf.length}{' '}
            {activeShelf.length === 1
              ? t.common.paintSingular
              : t.common.paintsPlural}
          </span>
        </div>

        {activeShelf.length > 0 && (
          <div className="inventory-swatch-preview" aria-hidden="true">
            {activeShelf.slice(0, 18).map((paint) => (
              <span
                key={paintKey(paint)}
                style={{ background: paint.hex }}
                title={`${paint.name} (${paint.brand})`}
              />
            ))}
          </div>
        )}

        {listMode === 'owned' ? (
          <div className="inventory-rail-actions">
            {onExtractImage && (
              <button
                type="button"
                className="tool-primary"
                onClick={onExtractImage}
              >
                {t.inventory.nextStepExtract}{' '}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
            {onOpenColorPicker && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onOpenColorPicker}
              >
                <Palette size={15} aria-hidden="true" />{' '}
                {t.inventory.nextStepSearch}
              </button>
            )}
          </div>
        ) : (
          <div className="inventory-rail-actions">
            {onOpenBudget && wishlistItems.length > 0 && (
              <button
                type="button"
                className="tool-primary"
                onClick={async () => {
                  try {
                    const { added, estimated } =
                      await addPaintsToBudgetDraft(wishlistItems);
                    notify(
                      formatMessage(
                        estimated > 0
                          ? t.wishlist.sentToBudgetEstimateNotice
                          : t.wishlist.sentToBudgetNotice,
                        { count: added },
                      ),
                    );
                    onOpenBudget();
                  } catch {
                    notify(t.wishlist.sendToBudgetError, true);
                  }
                }}
              >
                <Calculator size={15} aria-hidden="true" />{' '}
                {t.wishlist.sendToBudgetBtn}
              </button>
            )}
            {wishlistItems.length > 0 && (
              <div className="wishlist-actions">
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  onClick={async () => {
                    try {
                      await copyTextToClipboard(
                        formatWishlistExportText(wishlistItems),
                      );
                      notify(t.wishlist.copiedNotice);
                    } catch {
                      notify(t.wishlist.copyError, true);
                    }
                  }}
                >
                  <Copy size={14} aria-hidden="true" /> {t.wishlist.copyListBtn}
                </button>
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  onClick={() => {
                    downloadBlob(
                      new Blob([formatWishlistExportText(wishlistItems)], {
                        type: 'text/plain;charset=utf-8',
                      }),
                      'lista-tintas-pincel-guia.txt',
                    );
                  }}
                >
                  <Download size={14} aria-hidden="true" />{' '}
                  {t.wishlist.downloadListBtn}
                </button>
              </div>
            )}
            {onExtractImage && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onExtractImage}
              >
                {t.inventory.nextStepExtract}{' '}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
