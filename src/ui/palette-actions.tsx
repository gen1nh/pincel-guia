import { useMemo, useRef, useState } from 'react';
import { Bookmark, Calculator, ShoppingCart } from 'lucide-react';
import {
  formatPaintMeta,
  paintId,
  type CatalogPaint,
} from '../domain/color/catalog';
import { matchPaints } from '../domain/color/match';
import type { SavedRecipe } from '../domain/color/saved-recipe';
import { useCatalogWhenIdle } from '../infrastructure/use-catalog';
import { setWishlistPaint } from '../infrastructure/use-wishlist-paints';
import { addPaintsToBudgetDraft } from '../infrastructure/material-cost-draft-store';
import { updateRecipes } from '../infrastructure/recipe-store';
import { useStudioNotice } from './studio-notice';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { formatMessage } from '../domain/i18n';
import { StudioDialog } from './studio-dialog';
import './palette-actions.css';

export type PaletteTone = { label: string; hex: string };

export type PaletteNearest = {
  tone: PaletteTone;
  paint: CatalogPaint;
  distance: number;
};

/** Nearest catalog paint per tone; approximation, never an exact match claim. */
export function nearestPaintsForTones(
  tones: readonly PaletteTone[],
  catalog: readonly CatalogPaint[],
): PaletteNearest[] {
  if (!catalog.length) return [];
  return tones.flatMap((tone) => {
    const match = matchPaints(tone.hex, catalog, 1)[0];
    return match
      ? [{ tone, paint: match.paint, distance: match.distance }]
      : [];
  });
}

export function uniquePalettePaints(
  nearest: readonly PaletteNearest[],
): CatalogPaint[] {
  const seen = new Set<string>();
  return nearest.flatMap(({ paint }) => {
    const id = paintId(paint);
    if (seen.has(id)) return [];
    seen.add(id);
    return [paint];
  });
}

/**
 * A saved palette is a shopping/study list, not a mixing formula:
 * the note says so, so reopening it in the mixer never pretends the
 * five paints should be mixed together.
 */
export function buildPaletteRecipe(
  name: string,
  baseHex: string,
  nearest: readonly PaletteNearest[],
  id: string,
): SavedRecipe {
  return {
    id,
    name,
    hex: baseHex,
    thinner: 0,
    // SavedRecipe caps the note at 240 chars: tones only, the paint
    // names already travel in `paints`.
    applicationNote: (
      'Paleta salva (tinta próxima de cada tom, não misturar entre si): ' +
      nearest
        .map(({ tone }) => `${tone.label} ${tone.hex.toUpperCase()}`)
        .join(' · ')
    ).slice(0, 240),
    paints: uniquePalettePaints(nearest).map((paint) => ({
      name: paint.name,
      brand: paint.brand,
      code: paint.code,
      range: paint.range,
      hex: paint.hex,
      drops: 1,
      paintId: paintId(paint),
    })),
  };
}

export function PaletteActions({
  tones,
  paletteName,
  baseHex,
  onOpenAtelier,
  onOpenBudget,
  onOpenWishlist,
}: {
  tones: readonly PaletteTone[];
  paletteName: string;
  baseHex: string;
  onOpenAtelier?: () => void;
  onOpenBudget?: () => void;
  onOpenWishlist?: () => void;
}) {
  const notify = useStudioNotice();
  const { t } = useStudioPreferences();
  const cs = t.celShading;
  const { paints: catalog, loading, error } = useCatalogWhenIdle();
  const [busy, setBusy] = useState('');
  const nearestDialog = useRef<HTMLDialogElement>(null);
  const [done, setDone] = useState('');
  const nearest = useMemo(
    () => nearestPaintsForTones(tones, catalog),
    [tones, catalog],
  );
  const unique = useMemo(() => uniquePalettePaints(nearest), [nearest]);
  const ready = nearest.length > 0 && !busy;

  async function savePalette() {
    setBusy('save');
    try {
      const recipe = buildPaletteRecipe(
        paletteName,
        baseHex,
        nearest,
        crypto.randomUUID(),
      );
      await updateRecipes((current) => [...current, recipe]);
      setDone(formatMessage(cs.paletteSavedNamed, { name: paletteName }));
      notify(cs.paletteSaved);
    } catch {
      notify(cs.paletteSaveError, true);
    } finally {
      setBusy('');
    }
  }

  function addToWishlist() {
    let failed = false;
    for (const paint of unique) {
      if (!setWishlistPaint(paint, true).ok) failed = true;
    }
    if (failed) {
      notify(cs.wishlistUpdateError, true);
      return;
    }
    setDone(
      formatMessage(
        unique.length === 1
          ? cs.wishlistAddedSingular
          : cs.wishlistAddedPlural,
        { count: unique.length },
      ),
    );
    notify(cs.wishlistUpdated);
  }

  async function addToBudget() {
    setBusy('budget');
    try {
      const result = await addPaintsToBudgetDraft(unique);
      setDone(
        result.added
          ? formatMessage(
              result.added === 1 ? cs.budgetAddedSingular : cs.budgetAddedPlural,
              {
                count: result.added,
                estimated: result.estimated ? cs.budgetEstimatedSuffix : '',
              },
            )
          : cs.budgetAlreadyPalette,
      );
      notify(cs.budgetUpdatedPalette);
    } catch {
      notify(t.common.budgetUpdateError, true);
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="palette-actions">
      <div className="pg-actions">
        <button
          type="button"
          className="tool-primary"
          disabled={!ready}
          onClick={() => void savePalette()}
        >
          <Bookmark size={16} aria-hidden="true" /> {cs.savePalette}
        </button>
      </div>
      <div className="pg-actions pg-actions--pair">
        <button
          type="button"
          className="tool-secondary"
          disabled={!ready}
          onClick={addToWishlist}
        >
          <ShoppingCart size={16} aria-hidden="true" /> {cs.buyTones}
        </button>
        <button
          type="button"
          className="tool-secondary"
          disabled={!ready}
          onClick={() => void addToBudget()}
        >
          <Calculator size={16} aria-hidden="true" /> {cs.tonesInBudget}
        </button>
      </div>
      {loading && (
        <p className="palette-actions-note">{t.common.catalogLoading}</p>
      )}
      {error && (
        <p className="palette-actions-note" role="alert">
          {cs.catalogUnavailablePalette}
        </p>
      )}
      {nearest.length > 0 && (
        <>
          <button
            type="button"
            className="tool-secondary palette-actions-nearest-trigger"
            onClick={() => nearestDialog.current?.showModal()}
          >
            {cs.nearestPerTone}
          </button>
          <StudioDialog
            dialogRef={nearestDialog}
            title={cs.nearestPerToneTitle}
          >
            <ul className="palette-actions-nearest-list">
              {nearest.map(({ tone, paint, distance }) => (
                <li key={tone.label + tone.hex}>
                  <span
                    className="palette-actions-swatch pg-swatch-fill"
                    style={{ background: tone.hex }}
                    aria-hidden="true"
                  />
                  <span>
                    {tone.label} {tone.hex.toUpperCase()} →{' '}
                    <strong>{paint.name}</strong>
                    {formatPaintMeta(paint)
                      ? ` · ${formatPaintMeta(paint)}`
                      : ''}
                    {` · ${formatMessage(cs.distanceLabel, { distance: distance.toFixed(1) })}`}
                  </span>
                </li>
              ))}
            </ul>
            <p className="palette-actions-note">
              {cs.nearestApproxNote}
            </p>
            <div className="studio-dialog-actions">
              <button
                type="button"
                className="tool-secondary"
                onClick={() => nearestDialog.current?.close()}
              >
                {t.common.close}
              </button>
            </div>
          </StudioDialog>
        </>
      )}
      {done && (
        <p className="palette-actions-done" role="status">
          <span>{done}</span>
          {onOpenAtelier && (
            <button type="button" onClick={onOpenAtelier}>
              {cs.viewInAtelier}
            </button>
          )}
          {onOpenWishlist && (
            <button type="button" onClick={onOpenWishlist}>
              {cs.viewWishlist}
            </button>
          )}
          {onOpenBudget && (
            <button type="button" onClick={onOpenBudget}>
              {cs.openBudget}
            </button>
          )}
        </p>
      )}
    </div>
  );
}
