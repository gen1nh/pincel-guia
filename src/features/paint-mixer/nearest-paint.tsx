import { useDeferredValue, useMemo } from 'react';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import { matchPaints } from '../../domain/color/match';
import { useCatalogWhenIdle } from '../../infrastructure/use-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { CatalogStatus } from '../../ui/catalog-status';

export function NearestPaint({
  hex,
  onFindSimilar,
}: {
  hex: string;
  onFindSimilar?: (paint: CatalogPaint) => void;
}) {
  const { t } = useStudioPreferences();
  const np = t.nearestPaint;
  const target = useDeferredValue(hex);
  const { paints, status, retry } = useCatalogWhenIdle();
  const closest = useMemo(
    () =>
      paints.length ? matchPaints(target, paints, 1)[0]?.paint : undefined,
    [target, paints],
  );

  return (
    <section className="mix-nearest" aria-label={np.title}>
      <div className="mix-nearest-head">
        <h3>{np.title}</h3>
        {closest && <p className="muted mix-approx-note">{np.approxNote}</p>}
      </div>
      <CatalogStatus status={status} retry={retry} />
      {!status && !closest && <p role="status">{np.empty}</p>}
      {closest && (
        <div className="mix-nearest-body">
          <div className="mix-nearest-paint">
            <span
              className="catalog-swatch pg-swatch-fill"
              style={{ background: closest.hex }}
              aria-hidden="true"
            />
            <span>
              <strong>{closest.name}</strong>
              <span className="mix-nearest-meta">
                {formatPaintMeta(closest)}
              </span>
            </span>
          </div>
          {onFindSimilar && (
            <button
              type="button"
              className="tool-secondary"
              onClick={() => onFindSimilar(closest)}
            >
              {np.findEquivalents}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
