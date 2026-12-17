import { type RefObject, useMemo } from 'react';
import {
  formatPaintMeta,
  paintKey,
  type CatalogPaint,
} from '../domain/color/catalog';
import {
  classifyPaintFinish,
  findCrossBrandEquivalents,
} from '../domain/color/finish';
import { closenessLabel } from '../domain/color/match';
import type { RecipePaint } from '../domain/color/saved-recipe';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { StudioDialog } from './studio-dialog';

export function EquivalentsDialog({
  dialogRef,
  paint,
  paints,
  onClose,
  onMix,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  paint?: CatalogPaint;
  paints: CatalogPaint[];
  onClose: () => void;
  onMix: (paints: RecipePaint[]) => void;
}) {
  const { t } = useStudioPreferences();
  const equivalents = useMemo(
    () => (paint ? findCrossBrandEquivalents(paint, paints) : []),
    [paint, paints],
  );

  return (
    <StudioDialog
      dialogRef={dialogRef}
      title={
        paint
          ? `${t.brandCatalog.equivalentsTitle} · ${paint.name}`
          : t.brandCatalog.equivalentsTitle
      }
      onClose={onClose}
    >
      {paint && (
        <div className="equivalents-dialog-body">
          <div className="equivalents-source-card">
            <span
              className="catalog-swatch"
              style={{ background: paint.hex }}
              aria-hidden="true"
            />
            <div>
              <strong title={paint.name}>{paint.name}</strong>
              <small>
                {formatPaintMeta(paint)} ·{' '}
                {t.brandCatalog.finishes[classifyPaintFinish(paint)]}
              </small>
            </div>
          </div>
          <p className="muted">{t.brandCatalog.equivalentsSubtitle}</p>
          {equivalents.length === 0 ? (
            <p role="status">{t.brandCatalog.equivalentsEmpty}</p>
          ) : (
            <ul className="equivalents-list">
              {equivalents.map((item) => {
                const k = paintKey(item.paint);
                return (
                  <li key={k} className="equivalents-row">
                    <span
                      className="catalog-swatch"
                      style={{ background: item.paint.hex }}
                      aria-hidden="true"
                    />
                    <div className="equivalents-row-info">
                      <strong title={item.paint.name}>{item.paint.name}</strong>
                      <small title={formatPaintMeta(item.paint)}>{formatPaintMeta(item.paint)}</small>
                      <div className="equivalents-row-tags">
                        <span className="studio-tag-pill is-neutral">
                          {closenessLabel(item.distance)}
                        </span>
                        <span className="studio-tag-pill">
                          {item.sameFinish
                            ? t.brandCatalog.equivalentsSameFinish
                            : `${t.brandCatalog.finishes[item.finish]}`}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => {
                        dialogRef.current?.close();
                        onMix([{ ...item.paint, drops: 1 }]);
                      }}
                    >
                      {t.common.usePaint}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </StudioDialog>
  );
}
