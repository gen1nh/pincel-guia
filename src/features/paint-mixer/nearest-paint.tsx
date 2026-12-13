import { useDeferredValue, useMemo } from 'react';
import { formatPaintMeta } from '../../domain/color/catalog';
import { matchPaints } from '../../domain/color/match';
import { useCatalog } from '../../infrastructure/use-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

export function NearestPaint({ hex }: { hex: string }) {
  const { t } = useStudioPreferences();
  const np = t.nearestPaint;
  const target = useDeferredValue(hex);
  const { paints, status, retry } = useCatalog();
  const closest = useMemo(
    () =>
      paints.length ? matchPaints(target, paints, 1)[0]?.paint : undefined,
    [target, paints],
  );

  return (
    <section className="mix-nearest" aria-label={np.title}>
      <h3>{np.title}</h3>
      {status && <p role="status">{status}</p>}
      {retry && (
        <button type="button" className="tool-secondary" onClick={retry}>
          {t.common.retry}
        </button>
      )}
      {!status && !closest && <p role="status">{np.empty}</p>}
      {closest && (
        <>
          <div className="mix-nearest-paint">
            <span
              className="catalog-swatch"
              style={{ background: closest.hex }}
              aria-hidden="true"
            />
            <span>
              <strong>{closest.name}</strong>
              <small>{formatPaintMeta(closest)}</small>
            </span>
          </div>
          <p className="muted">{np.approxNote}</p>
        </>
      )}
    </section>
  );
}
