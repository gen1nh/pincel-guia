import { useDeferredValue, useMemo } from 'react';
import { ChevronRight } from 'lucide-react';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import { matchPaints } from '../../domain/color/match';
import { useCatalogWhenIdle } from '../../infrastructure/use-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { CatalogStatus } from '../../ui/catalog-status';

/**
 * Frame principal: uma linha só no pé da prévia,
 * "Tinta mais próxima: {nome} ›", sem painel competindo.
 */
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
      <CatalogStatus status={status} retry={retry} />
      {!status && !closest && <p role="status">{np.empty}</p>}
      {closest &&
        (onFindSimilar ? (
          <button
            type="button"
            className="mix-nearest-line"
            aria-label={`${np.title}: ${closest.name}, ${formatPaintMeta(closest)}. ${np.approxNote} ${np.findEquivalents}`}
            onClick={() => onFindSimilar(closest)}
          >
            <span
              className="mix-nearest-swatch"
              style={{ background: closest.hex }}
              aria-hidden="true"
            />
            <span>
              {np.title}: <strong>{closest.name}</strong>
            </span>
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        ) : (
          <p className="mix-nearest-line">
            <span
              className="mix-nearest-swatch"
              style={{ background: closest.hex }}
              aria-hidden="true"
            />
            <span>
              {np.title}: <strong>{closest.name}</strong>
            </span>
          </p>
        ))}
    </section>
  );
}
