import { useEffect, useState } from 'react';
import {
  Calculator,
  Camera,
  Copy,
  Download,
  Grid2x2,
  ImagePlus,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  searchCatalog,
  type CatalogPaint,
} from '../../domain/color/catalog';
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
  status,
  retry,
  onMix,
  onFindSimilar,
  onBrowseBrands,
  onExtractImage,
  onOpenBudget,
}: {
  paints: CatalogPaint[];
  status?: string;
  retry?: () => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onBrowseBrands?: () => void;
  onExtractImage?: () => void;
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
  const [query, setQuery] = useState('');
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState('');
  const wishlistItems = paints.filter((paint) => wantedIds.has(paintKey(paint)));
  const ownedItems = paints.filter((paint) => ids.has(paintKey(paint)));
  const activeShelf = listMode === 'wishlist' ? wishlistItems : ownedItems;
  const results = query.trim()
    ? searchCatalog(paints, query)
    : activeShelf;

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
              }}
            >
              {t.wishlist.tabWishlist} ({wantedIds.size})
            </button>
          </div>
        </div>

        <div className="inventory-toolbar">
          <FilterBar
            as="div"
            variant="inline"
            ariaLabel={t.inventory.searchLabel}
            search={{
              ariaLabel: t.inventory.searchLabel,
              placeholder: t.inventory.searchPlaceholder,
              value: query,
              onChange: setQuery,
              onClear: () => setQuery(''),
            }}
          />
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
        </div>

        {reading && <StudioLoader label={t.inventory.readingStatus} />}
        {!reading && message && <p role="status">{message}</p>}
        <CatalogStatus status={status} retry={retry} />

        {!status && !results.length && (
          <div className="inventory-empty-box">
            <p className="muted">
              {query
                ? t.inventory.emptySearch
                : listMode === 'wishlist'
                  ? t.wishlist.emptyWishlist
                  : t.inventory.emptyOwned}
            </p>
            {!query && (
              <small className="muted">{t.inventory.privacyBeforeUpload}</small>
            )}
            {query && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={() => setQuery('')}
              >
                {t.common.clearFilter}
              </button>
            )}
          </div>
        )}

        {results.length > 0 && (
          <PaintSwatchGrid
            items={results}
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
            onMix={onMix}
            onFindSimilar={onFindSimilar}
            onError={setMessage}
          />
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
                className={
                  ids.size > 0 ? 'tool-primary' : 'tool-secondary'
                }
                onClick={onExtractImage}
              >
                <ImagePlus size={16} aria-hidden="true" />{' '}
                {t.inventory.nextStepExtract}
              </button>
            )}
            {onFindSimilar && ownedItems[0] && (
              <button
                type="button"
                className="tool-secondary"
                onClick={() =>
                  onFindSimilar(ownedItems[0]!.hex, ownedItems[0]!.name)
                }
              >
                <Search size={15} aria-hidden="true" />{' '}
                {t.inventory.nextStepSearch}
              </button>
            )}
            {onBrowseBrands && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onBrowseBrands}
              >
                <Grid2x2 size={15} aria-hidden="true" />{' '}
                {t.inventory.exploreBrandsBtn}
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
            {onBrowseBrands && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onBrowseBrands}
              >
                <Grid2x2 size={15} aria-hidden="true" />{' '}
                {t.inventory.exploreBrandsBtn}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
