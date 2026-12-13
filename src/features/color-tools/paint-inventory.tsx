import { useState } from 'react';
import { Camera, Grid2x2 } from 'lucide-react';
import {
  searchCatalog,
  type CatalogPaint,
} from '../../domain/color/catalog';
import { IMAGE_LIMITS } from '../../domain/site-config';
import { StudioLoader } from '../../ui/studio-loader';
import {
  paintKey,
  setOwnedPaint,
  useOwnedPaints,
} from '../../infrastructure/use-owned-paints';
import { FilterBar } from '../../ui/filter-bar';
import type { MixOriginNote, RecipePaint } from '../../domain/color/saved-recipe';
import { PaintSwatchGrid } from './brand-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

async function normalizeOcrInput(file: File): Promise<Blob | File> {
  if (file.size > IMAGE_LIMITS.maxBytes) {
    throw new RangeError('Use uma foto de até 20 MB.');
  }
  if (typeof createImageBitmap !== 'function') return file;
  const bitmap = await createImageBitmap(file);
  try {
    const maxEdge = 1600;
    const largest = Math.max(bitmap.width, bitmap.height);
    if (largest <= maxEdge) return file;
    const scale = maxEdge / largest;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error('Falha ao preparar imagem')),
        'image/png',
      ),
    );
  } finally {
    bitmap.close();
  }
}

export function PaintInventory({
  paints,
  status,
  retry,
  onMix,
  onFindSimilar,
  onBrowseBrands,
}: {
  paints: CatalogPaint[];
  status?: string;
  retry?: () => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onBrowseBrands?: () => void;
}) {
  const { t } = useStudioPreferences();
  const ids = useOwnedPaints();
  const [query, setQuery] = useState('');
  const [reading, setReading] = useState(false);
  const [message, setMessage] = useState('');
  const results = query.trim()
    ? searchCatalog(paints, query)
    : paints.filter((paint) => ids.has(paintKey(paint)));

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
            (line) => line.length > 2 && searchCatalog(paints, line).length,
          ) ??
          tokens.find(
            (token) => token.length > 3 && searchCatalog(paints, token).length,
          ) ??
          lines.find((line) => line.length > 2);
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
    <section className="tool-surface inventory-section">
      <div className="color-results-head">
        <div>
          <h2>{t.inventory.title}</h2>
          <p className="muted">{t.inventory.subtitle}</p>
        </div>
        {ids.size > 0 && (
          <small className="color-results-count">
            {ids.size}{' '}
            {ids.size === 1
              ? t.inventory.savedSingular
              : t.inventory.savedPlural}
          </small>
        )}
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
        <label className="image-upload is-loaded inventory-upload">
          <span className="image-upload-badge" aria-hidden="true">
            <Camera size={16} />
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
      </div>

      {reading && <StudioLoader label={t.inventory.readingStatus} />}
      {!reading && message && <p role="status">{message}</p>}
      {status && <p role="status">{status}</p>}
      {retry && (
        <button type="button" className="tool-secondary" onClick={retry}>
          {t.common.retry}
        </button>
      )}
      {!status && !results.length && (
        <div className="inventory-empty-box">
          <p className="muted">
            {query ? t.inventory.emptySearch : t.inventory.emptyOwned}
          </p>
          {!query && onBrowseBrands && (
            <button
              type="button"
              className="tool-secondary"
              onClick={onBrowseBrands}
            >
              <Grid2x2 size={16} aria-hidden="true" />{' '}
              {t.inventory.exploreBrandsBtn}
            </button>
          )}
        </div>
      )}

      {results.length > 0 && (
        <PaintSwatchGrid
          items={results}
          owned={ids}
          onToggleOwned={(paint, checked) => {
            setOwnedPaint(paint, checked);
            setMessage('');
          }}
          onMix={onMix}
          onFindSimilar={onFindSimilar}
          onError={setMessage}
        />
      )}
    </section>
  );
}
