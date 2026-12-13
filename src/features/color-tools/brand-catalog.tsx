import { useMemo, useState } from 'react';
import { ArrowUpRight, Search, Sparkles } from 'lucide-react';
import {
  formatPaintMeta,
  searchCatalog,
  type CatalogPaint,
} from '../../domain/color/catalog';
import { paintKey, setOwnedPaint } from '../../infrastructure/use-owned-paints';
import { FilterBar } from '../../ui/filter-bar';
import type { MixOriginNote, RecipePaint } from '../../domain/color/saved-recipe';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

export function PaintSwatchGrid({
  items,
  owned,
  onToggleOwned,
  onMix,
  onFindSimilar,
  onError,
}: {
  items: readonly CatalogPaint[];
  owned: ReadonlySet<string>;
  onToggleOwned: (paint: CatalogPaint, checked: boolean) => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onError?: (message: string) => void;
}) {
  const { t } = useStudioPreferences();
  return (
    <ul className="brand-swatch-grid">
      {items.map((paint) => {
        const key = paintKey(paint);
        const isOwned = owned.has(key);
        const meta = formatPaintMeta(paint);
        return (
          <li key={key} className="paint-square-card">
            <div
              className="paint-square-swatch"
              style={{ background: paint.hex }}
              aria-hidden="true"
            >
              <span className="paint-square-hex">{paint.hex.toUpperCase()}</span>
            </div>
            <div className="paint-square-body">
              <strong title={paint.name}>{paint.name}</strong>
              <small title={meta}>{meta}</small>
            </div>
            <div className="paint-square-footer">
              <label className="paint-square-owned">
                <input
                  type="checkbox"
                  aria-label={`${paint.name} · ${meta} · Tenho na bancada`}
                  checked={isOwned}
                  onChange={(event) => {
                    try {
                      onToggleOwned(paint, event.target.checked);
                    } catch {
                      onError?.(
                        'Não foi possível guardar as tintas neste navegador.',
                      );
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
                {onFindSimilar && (
                  <button
                    type="button"
                    className="paint-square-action"
                    title={`Buscar cores próximas de ${paint.name}`}
                    aria-label={`Buscar cores próximas de ${paint.name}`}
                    onClick={() => onFindSimilar(paint.hex, paint.name)}
                  >
                    <Search size={14} aria-hidden="true" />
                  </button>
                )}
                {onMix && (
                  <button
                    type="button"
                    className="paint-square-action"
                    title={`Abrir ${paint.name} no misturador`}
                    aria-label={`Abrir ${paint.name} no misturador`}
                    onClick={() => onMix([{ ...paint, drops: 1 }])}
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
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedRange, setSelectedRange] = useState('');
  const [query, setQuery] = useState('');
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [limit, setLimit] = useState(48);
  const [storageError, setStorageError] = useState('');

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
    const searched = query.trim() ? searchCatalog(paints, query) : paints;
    return searched.filter(
      (paint) =>
        (!selectedBrand || paint.brand === selectedBrand) &&
        (!selectedRange || paint.range === selectedRange) &&
        (!onlyOwned || owned.has(paintKey(paint))),
    );
  }, [paints, query, selectedBrand, selectedRange, onlyOwned, owned]);

  const visible = filtered.slice(0, limit);

  function handleBrandSelect(next: string) {
    setSelectedBrand(next);
    setSelectedRange('');
    setLimit(48);
  }

  return (
    <section className="tool-surface brand-catalog-section">
      <div className="color-results-head">
        <div>
          <h2>{t.brandCatalog.title}</h2>
          <p className="muted">{t.brandCatalog.subtitle}</p>
        </div>
        <small className="color-results-count">
          {filtered.length}{' '}
          {filtered.length === 1
            ? t.common.paintSingular
            : t.common.paintsPlural}
        </small>
      </div>

      {brandSummaries.length > 0 && (
        <div
          className="brand-overview-strip"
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
                  <span key={`${brand}-${index}`} style={{ background: hex }} />
                ))}
              </div>
            </button>
          ))}
        </div>
      )}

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
        selects={
          ranges.length > 1
            ? [
                {
                  label: t.brandCatalog.lineLabel,
                  value: selectedRange,
                  emptyLabel: t.brandCatalog.allLines,
                  options: ranges,
                  onChange: (value) => {
                    setSelectedRange(value);
                    setLimit(48);
                  },
                },
              ]
            : undefined
        }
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
          query || selectedBrand || selectedRange || onlyOwned
            ? () => {
                setQuery('');
                setSelectedBrand('');
                setSelectedRange('');
                setOnlyOwned(false);
                setLimit(48);
              }
            : undefined
        }
      />

      {status && <p role="status">{status}</p>}
      {storageError && <p role="alert">{storageError}</p>}
      {retry && (
        <button type="button" className="tool-secondary" onClick={retry}>
          {t.common.retry}
        </button>
      )}

      {!status && filtered.length === 0 ? (
        <p className="muted">
          {onlyOwned
            ? t.brandCatalog.emptyOwned
            : t.brandCatalog.emptySearch}
        </p>
      ) : (
        <>
          <PaintSwatchGrid
            items={visible}
            owned={owned}
            onToggleOwned={(paint, checked) => {
              setStorageError('');
              setOwnedPaint(paint, checked);
            }}
            onMix={onMix}
            onFindSimilar={onFindSimilar}
            onError={setStorageError}
          />
          {limit < filtered.length && (
            <div className="brand-catalog-more">
              <button
                type="button"
                className="tool-secondary"
                onClick={() => setLimit((current) => current + 60)}
              >
                <Sparkles size={15} aria-hidden="true" />
                {t.brandCatalog.showMorePrefix} ({filtered.length - limit}{' '}
                {t.brandCatalog.remainingSuffix})
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
