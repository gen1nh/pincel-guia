import { type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  Search,
  X,
} from 'lucide-react';
import { formatPaintMeta, type CatalogPaint } from '../domain/color/catalog';
import { findCrossBrandEquivalents } from '../domain/color/finish';
import { colorDistance } from '../domain/color/match';
import type { MixOriginNote, RecipePaint } from '../domain/color/saved-recipe';
import { formatMessage, type UiDictionary } from '../domain/i18n';
import {
  closenessKeyFor,
  paintIdentity,
  physicalInfo,
  toRecipePaint,
  type PaintLike,
} from '../features/color-tools/paint-calculation';
import {
  paintKey,
  setOwnedPaint,
  useOwnedPaints,
} from '../infrastructure/use-owned-paints';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import {
  setWishlistPaint,
  useWishlistPaints,
} from '../infrastructure/use-wishlist-paints';
import { StudioDialog } from './studio-dialog';

/**
 * Store writes return boolean/result in the integrated contract; treat
 * `false` (or `{ ok: false }`) and throws as a visible failure.
 */
export function applyStoreToggle(
  write: (paint: CatalogPaint, value: boolean) => unknown,
  paint: CatalogPaint,
  value: boolean,
  onError?: (message: string) => void,
  errorMessage?: string,
): boolean {
  try {
    const result = write(paint, value) as
      boolean | { ok?: boolean } | undefined;
    if (
      result === false ||
      (typeof result === 'object' && result !== null && result.ok === false)
    ) {
      if (errorMessage) onError?.(errorMessage);
      return false;
    }
    return true;
  } catch {
    if (errorMessage) onError?.(errorMessage);
    return false;
  }
}

export function paintFinishLabel(t: UiDictionary, paint: CatalogPaint): string {
  const finish = physicalInfo(paint).finish;
  return (
    t.brandCatalog.finishes[finish as keyof typeof t.brandCatalog.finishes] ??
    String(finish)
  );
}

function paintUseKindLabel(t: UiDictionary, paint: CatalogPaint): string {
  const useKind = physicalInfo(paint).useKind;
  if (useKind === 'fluorescent') return t.colorSearch.useKindFluorescent;
  if (useKind === 'transparent') return t.colorSearch.useKindTransparent;
  return (
    t.brandCatalog.finishes[useKind as keyof typeof t.brandCatalog.finishes] ??
    useKind
  );
}

export function paintOpacityLabel(
  t: UiDictionary,
  paint: CatalogPaint,
): string {
  const opacity = physicalInfo(paint).opacity.toLowerCase();
  if (opacity.includes('semi')) return t.colorSearch.opacitySemiTransparent;
  if (opacity === 'transparent') return t.colorSearch.opacityTransparent;
  if (opacity === 'opaque') return t.colorSearch.opacityOpaque;
  return t.colorSearch.opacityUnknown;
}

export function closenessText(t: UiDictionary, distance: number): string {
  const key = closenessKeyFor(distance);
  return key === 'veryClose'
    ? t.colorSearch.closenessVeryClose
    : key === 'close'
      ? t.colorSearch.closenessClose
      : key === 'approximation'
        ? t.colorSearch.closenessApproximation
        : t.colorSearch.closenessFar;
}

export function formatDistance(distance: number): string {
  return distance.toFixed(1);
}

function useDialogFocus(
  dialogRef: RefObject<HTMLDialogElement | null>,
  openKey: string | undefined,
  closeRef: RefObject<HTMLButtonElement | null>,
) {
  const openerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!openKey) return;
    openerRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const frame = requestAnimationFrame(() => {
      if (dialogRef.current?.open) closeRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [openKey, dialogRef, closeRef]);
  return () => {
    const opener = openerRef.current;
    if (opener && document.contains(opener)) opener.focus();
  };
}

function PaintListActions({
  paint,
  onError,
  onFindSimilar,
  onMix,
  closeDialog,
}: {
  paint: CatalogPaint;
  onError?: (message: string) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onMix: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  closeDialog: () => void;
}) {
  const { t } = useStudioPreferences();
  const owned = useOwnedPaints();
  const wanted = useWishlistPaints();
  const key = paintKey(paint);
  const isOwned = owned.has(key);
  const isWanted = wanted.has(key);
  return (
    <div className="pg-actions pg-actions--row equivalents-actions">
      <button
        type="button"
        className={`paint-square-action${isOwned ? ' is-wanted' : ''}`}
        aria-pressed={isOwned}
        aria-label={`${t.colorSearch.markOwned}: ${paint.name}`}
        onClick={() =>
          applyStoreToggle(
            setOwnedPaint,
            paint,
            !isOwned,
            onError,
            t.colorSearch.storeError,
          )
        }
      >
        <Check size={12} aria-hidden="true" /> {t.colorSearch.markOwned}
      </button>
      <button
        type="button"
        className={`paint-square-action${isWanted ? ' is-wanted' : ''}`}
        aria-pressed={isWanted}
        aria-label={`${
          isWanted ? t.colorSearch.inBuyListLabel : t.colorSearch.wantBuyLabel
        }: ${paint.name}`}
        onClick={() =>
          applyStoreToggle(
            setWishlistPaint,
            paint,
            !isWanted,
            onError,
            t.colorSearch.storeError,
          )
        }
      >
        <Bookmark size={12} aria-hidden="true" />
        {isWanted ? t.colorSearch.inBuyListLabel : t.colorSearch.wantBuyLabel}
      </button>
      {onFindSimilar && (
        <button
          type="button"
          className="paint-square-action"
          aria-label={formatMessage(t.brandCatalog.findSimilarLabel, {
            name: paint.name,
          })}
          onClick={() => {
            closeDialog();
            onFindSimilar(paint.hex, paint.name);
          }}
        >
          <Search size={12} aria-hidden="true" />
          {t.colorSearch.findNearby}
        </button>
      )}
      <button
        type="button"
        className="paint-square-action"
        aria-label={formatMessage(t.brandCatalog.openMixerLabel, {
          name: paint.name,
        })}
        onClick={() => {
          closeDialog();
          onMix([toRecipePaint(paint, 1)]);
        }}
      >
        <ArrowUpRight size={12} aria-hidden="true" />
        {t.colorSearch.openInMixer}
      </button>
    </div>
  );
}

export function EquivalentsDialog({
  dialogRef,
  paint,
  paints,
  onClose,
  onMix,
  onFindSimilar,
  onError,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  paint?: CatalogPaint;
  paints: CatalogPaint[];
  onClose: () => void;
  onMix: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onError?: (message: string) => void;
}) {
  const { t } = useStudioPreferences();
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreFocus = useDialogFocus(
    dialogRef,
    paint ? paintIdentity(paint) : undefined,
    closeRef,
  );
  const equivalents = useMemo(
    () =>
      paint
        ? [...findCrossBrandEquivalents(paint, paints)].sort(
            (a, b) =>
              a.distance +
              (a.sameFinish ? 0 : 2.5) -
              (b.distance + (b.sameFinish ? 0 : 2.5)),
          )
        : [],
    [paint, paints],
  );

  function close() {
    dialogRef.current?.close();
  }

  return (
    <StudioDialog
      dialogRef={dialogRef}
      title={
        paint
          ? `${t.brandCatalog.equivalentsTitle} · ${paint.name}`
          : t.brandCatalog.equivalentsTitle
      }
      onClose={() => {
        restoreFocus();
        onClose();
      }}
    >
      <div className="paint-dialog-head-actions">
        <button
          type="button"
          ref={closeRef}
          className="tool-secondary tool-compact"
          onClick={close}
        >
          <X size={18} aria-hidden="true" />
          <span className="sr-only">{t.common.close}</span>
        </button>
      </div>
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
                {formatPaintMeta(paint)} · {paintFinishLabel(t, paint)} ·{' '}
                <code>{paint.hex.toUpperCase()}</code>
              </small>
            </div>
          </div>
          <p className="muted">{t.brandCatalog.equivalentsSubtitle}</p>
          {equivalents.length === 0 ? (
            <p role="status">{t.brandCatalog.equivalentsEmpty}</p>
          ) : (
            <ul className="equivalents-list">
              {equivalents.map((item) => (
                <li key={paintIdentity(item.paint)} className="equivalents-row">
                  <span
                    className="catalog-swatch"
                    style={{ background: item.paint.hex }}
                    aria-hidden="true"
                  />
                  <div className="equivalents-row-info">
                    <strong title={item.paint.name}>{item.paint.name}</strong>
                    <small title={formatPaintMeta(item.paint)}>
                      {formatPaintMeta(item.paint)} ·{' '}
                      <code>{item.paint.hex.toUpperCase()}</code>
                    </small>
                    <p className="equivalents-row-meta muted">
                      {closenessText(t, item.distance)} ·{' '}
                      {formatMessage(t.colorSearch.distanceLabel, {
                        distance: formatDistance(item.distance),
                      })}{' '}
                      ·{' '}
                      {item.sameFinish
                        ? t.brandCatalog.equivalentsSameFinish
                        : paintFinishLabel(t, item.paint)}
                    </p>
                    <PaintListActions
                      paint={item.paint}
                      onError={onError}
                      onFindSimilar={onFindSimilar}
                      onMix={onMix}
                      closeDialog={close}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </StudioDialog>
  );
}

export function PaintDetailDialog({
  dialogRef,
  paint,
  target,
  distance,
  inSession = false,
  onClose,
  onMix,
  onFindSimilar,
  onEquivalents,
  onUseSession,
  onError,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  paint?: CatalogPaint;
  target?: string;
  distance?: number;
  inSession?: boolean;
  onClose: () => void;
  onMix: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onEquivalents?: (paint: CatalogPaint) => void;
  onUseSession?: (paint: CatalogPaint) => void;
  onError?: (message: string) => void;
}) {
  const { t } = useStudioPreferences();
  const owned = useOwnedPaints();
  const wanted = useWishlistPaints();
  const closeRef = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState('');
  const restoreFocus = useDialogFocus(
    dialogRef,
    paint ? paintIdentity(paint) : undefined,
    closeRef,
  );

  function close() {
    dialogRef.current?.close();
  }

  const like = paint as PaintLike | undefined;
  const physical = paint ? physicalInfo(paint) : undefined;
  const shownDistance =
    distance ??
    (paint && target ? colorDistance(target, paint.hex) : undefined);
  const limitations: string[] = [];
  if (physical?.metallic) limitations.push(t.colorSearch.limitationMetallic);
  if (physical?.fluorescent) {
    limitations.push(t.colorSearch.limitationFluorescent);
  }
  if (physical?.transparent) {
    limitations.push(t.colorSearch.limitationTransparent);
  }
  if (physical?.spray) limitations.push(t.colorSearch.limitationSpray);
  if (physical?.technical) {
    limitations.push(t.colorSearch.limitationTechnical);
  }
  if (physical && !physical.mixable && !physical.technical && !physical.spray) {
    limitations.push(t.colorSearch.limitationNotMixable);
  }
  limitations.push(t.colorSearch.limitationGeneric);

  return (
    <StudioDialog
      dialogRef={dialogRef}
      title={paint ? paint.name : t.brandCatalog.detailBtn}
      onClose={() => {
        setNotice('');
        restoreFocus();
        onClose();
      }}
    >
      <div className="paint-dialog-head-actions">
        <button
          type="button"
          ref={closeRef}
          className="tool-secondary tool-compact"
          onClick={close}
        >
          <X size={18} aria-hidden="true" />
          <span className="sr-only">{t.common.close}</span>
        </button>
      </div>
      {paint && physical && (
        <div className="equivalents-dialog-body paint-detail-body">
          <p className="paint-detail-meta">
            <span>{formatPaintMeta(paint) || paint.brand}</span>
          </p>
          <div className="paint-detail-swatches">
            {target && (
              <span className="paint-detail-swatch-item">
                <span
                  className="paint-detail-swatch"
                  style={{ background: target }}
                  aria-hidden="true"
                />
                <small>
                  {formatMessage(t.colorSearch.targetHex, { hex: '' }).trim()}
                </small>
                <code>{target.toUpperCase()}</code>
              </span>
            )}
            <span className="paint-detail-swatch-item">
              <span
                className="paint-detail-swatch"
                style={{ background: paint.hex }}
                aria-hidden="true"
              />
              <small>{paint.name}</small>
              <code>{paint.hex.toUpperCase()}</code>
            </span>
          </div>

          <dl className="paint-detail-facts">
            {shownDistance !== undefined && (
              <div>
                <dt>
                  {formatMessage(t.colorSearch.distanceLabel, {
                    distance: '',
                  }).trim()}
                  <small>{closenessText(t, shownDistance)}</small>
                </dt>
                <dd>{formatDistance(shownDistance)}</dd>
              </div>
            )}
            <div>
              <dt>{t.colorSearch.detailFinish}</dt>
              <dd>{paintFinishLabel(t, paint)}</dd>
            </div>
            <div>
              <dt>{t.colorSearch.detailUseKind}</dt>
              <dd>{paintUseKindLabel(t, paint)}</dd>
            </div>
            <div>
              <dt>{t.colorSearch.detailOpacity}</dt>
              <dd>{paintOpacityLabel(t, paint)}</dd>
            </div>
            <div>
              <dt>{t.colorSearch.detailMixable}</dt>
              <dd>
                {!physical.mixable
                  ? t.colorSearch.detailMixableNo
                  : physical.caution
                    ? t.colorSearch.detailMixableCaution
                    : t.colorSearch.detailMixableYes}
              </dd>
            </div>
          </dl>

            <div className="pg-actions pg-actions--pair paint-detail-pair">
              {onFindSimilar && (
                <button
                  type="button"
                  className="tool-secondary"
                  aria-label={formatMessage(t.brandCatalog.findSimilarLabel, {
                    name: paint.name,
                  })}
                  onClick={() => {
                    close();
                    onFindSimilar(paint.hex, paint.name);
                  }}
                >
                  <Search size={16} aria-hidden="true" />
                  {t.colorSearch.findNearby}
                </button>
              )}
              <button
                type="button"
                className="tool-secondary"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(paint.hex.toUpperCase())
                    .then(
                      () => setNotice(t.colorSearch.hexCopied),
                      () => setNotice(t.colorSearch.copyFailed),
                    )
                    .catch(() => setNotice(t.colorSearch.copyFailed));
                }}
              >
                <Copy size={16} aria-hidden="true" /> {t.colorSearch.copyHex}
              </button>
              {onUseSession && (
                <button
                  type="button"
                  className="tool-secondary"
                  aria-pressed={inSession}
                  onClick={() => onUseSession(paint)}
                >
                  <Check size={16} aria-hidden="true" />
                  {inSession
                    ? t.colorSearch.inSessionLabel
                    : t.colorSearch.useSessionPaint}
                </button>
              )}
            </div>

          <section aria-label={t.colorSearch.detailProvenance}>
            <h3>{t.colorSearch.detailProvenance}</h3>
            <p className="muted">
              {like?.source
                ? formatMessage(t.colorSearch.detailSource, {
                    source: like.sourceBlob
                      ? `${like.source} · ${like.sourceBlob}`
                      : like.source,
                  })
                : t.colorSearch.detailSourceUnknown}
            </p>
            <p className="muted">
              {like?.hexConfidence === 'community'
                ? formatMessage(t.colorSearch.detailHexConfidence, {
                    value: t.colorSearch.hexConfidenceCommunity,
                  })
                : like?.hexConfidence !== undefined &&
                    like.hexConfidence !== 'unknown'
                  ? formatMessage(t.colorSearch.detailHexConfidence, {
                      value: String(like.hexConfidence),
                    })
                  : t.colorSearch.detailHexConfidenceUnknown}
            </p>
          </section>

          <section aria-label={t.colorSearch.detailLimitations}>
            <h3>{t.colorSearch.detailLimitations}</h3>
            <ul className="paint-detail-limitations">
              {limitations.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </section>

          {notice && (
            <p role="status" aria-live="polite">
              {notice}
            </p>
          )}

          {/* Terços iguais: Tenho / Quero comprar / Equivalentes.
              Misturar em largura total; complementos em metades. */}
          <div className="paint-detail-actions">
            <div className="pg-actions paint-detail-thirds">
              <button
                type="button"
                className="tool-secondary"
                aria-pressed={owned.has(paintKey(paint))}
                aria-label={`${t.colorSearch.markOwned}: ${paint.name}`}
                onClick={() =>
                  applyStoreToggle(
                    setOwnedPaint,
                    paint,
                    !owned.has(paintKey(paint)),
                    onError,
                    t.colorSearch.storeError,
                  )
                }
              >
                <Check size={16} aria-hidden="true" /> {t.colorSearch.markOwned}
              </button>
              <button
                type="button"
                className="tool-secondary"
                aria-pressed={wanted.has(paintKey(paint))}
                aria-label={`${
                  wanted.has(paintKey(paint))
                    ? t.colorSearch.inBuyListLabel
                    : t.colorSearch.wantBuyLabel
                }: ${paint.name}`}
                onClick={() =>
                  applyStoreToggle(
                    setWishlistPaint,
                    paint,
                    !wanted.has(paintKey(paint)),
                    onError,
                    t.colorSearch.storeError,
                  )
                }
              >
                <Bookmark size={16} aria-hidden="true" />
                {wanted.has(paintKey(paint))
                  ? t.colorSearch.inBuyListLabel
                  : t.colorSearch.wantBuyLabel}
              </button>
              {onEquivalents && (
                <button
                  type="button"
                  className="tool-secondary"
                  aria-label={`${t.brandCatalog.equivalentsBtn}: ${paint.name}`}
                  onClick={() => {
                    close();
                    onEquivalents(paint);
                  }}
                >
                  <ArrowLeftRight size={16} aria-hidden="true" />
                  {t.brandCatalog.equivalentsShort}
                </button>
              )}
            </div>
            <div className="pg-actions paint-detail-mix">
              <button
                type="button"
                className="tool-primary"
                aria-label={formatMessage(t.brandCatalog.openMixerLabel, {
                  name: paint.name,
                })}
                onClick={() => {
                  close();
                  onMix([toRecipePaint(paint, 1)]);
                }}
              >
                <ArrowUpRight size={16} aria-hidden="true" />
                {t.colorSearch.openInMixer}
              </button>
            </div>
          </div>
        </div>
      )}
    </StudioDialog>
  );
}
