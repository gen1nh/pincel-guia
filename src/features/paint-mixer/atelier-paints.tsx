import { useMemo, useState } from 'react';
import { Calculator } from 'lucide-react';
import { formatPaintMeta, paintKey } from '../../domain/color/catalog';
import { useCatalog } from '../../infrastructure/use-catalog';
import {
  resolveOwnedPaints,
  resolveWishlistPaints,
  setOwnedPaint,
  useCustomPaints,
  useOwnedPaints,
} from '../../infrastructure/use-owned-paints';
import {
  setWishlistPaint,
  useWishlistPaints,
} from '../../infrastructure/use-wishlist-paints';
import { addPaintsToBudgetDraft } from '../../infrastructure/material-cost-draft-store';
import { useStudioNotice } from '../../ui/studio-notice';

export type AtelierTab = 'receitas' | 'tintas' | 'quero-comprar';

/**
 * Tintas / Quero comprar inside the atelier: the saved lists, with the
 * full inventory (search over the whole catalog) one click away in
 * Encontrar cores instead of duplicated here.
 */
export function AtelierPaints({
  tab,
  onOpenInventory,
  onOpenBudget,
}: {
  tab: Exclude<AtelierTab, 'receitas'>;
  onOpenInventory?: (tab: Exclude<AtelierTab, 'receitas'>) => void;
  onOpenBudget?: () => void;
}) {
  const notify = useStudioNotice();
  const { paints: catalog, loading, error } = useCatalog();
  const ownedIds = useOwnedPaints();
  const wishlistIds = useWishlistPaints();
  const custom = useCustomPaints();
  const [busy, setBusy] = useState(false);
  const paints = useMemo(
    () =>
      tab === 'tintas'
        ? resolveOwnedPaints(catalog, ownedIds, custom.paints)
        : resolveWishlistPaints(catalog, wishlistIds),
    [tab, catalog, ownedIds, wishlistIds, custom.paints],
  );
  const isWishlist = tab === 'quero-comprar';

  async function sendToBudget() {
    setBusy(true);
    try {
      const result = await addPaintsToBudgetDraft(paints);
      notify(
        result.added
          ? `${result.added} ${result.added === 1 ? 'tinta entrou' : 'tintas entraram'} nos materiais do Orçamento${result.estimated ? ' (preço estimado, confira)' : ''}.`
          : 'Essas tintas já estão nos materiais do Orçamento.',
      );
      onOpenBudget?.();
    } catch {
      notify('Não foi possível atualizar o Orçamento.', true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className="tool-surface atelier-paints"
      aria-label={isWishlist ? 'Quero comprar' : 'Minhas tintas'}
    >
      <div className="atelier-paints-head">
        <h2>{isWishlist ? 'Quero comprar' : 'Minhas tintas'}</h2>
        <div className="atelier-paints-actions">
          {isWishlist && paints.length > 0 && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              disabled={busy}
              onClick={() => void sendToBudget()}
            >
              <Calculator size={15} aria-hidden="true" /> Levar ao Orçamento
            </button>
          )}
          {onOpenInventory && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={() => onOpenInventory(tab)}
            >
              {isWishlist ? 'Editar lista no inventário' : 'Marcar mais tintas'}
            </button>
          )}
        </div>
      </div>
      {loading && <p className="muted">Carregando catálogo…</p>}
      {error && (
        <p role="alert">
          Catálogo indisponível agora; sua lista continua salva.
        </p>
      )}
      {!loading && !error && paints.length === 0 && (
        <p className="muted">
          {isWishlist
            ? 'Nenhuma tinta na lista ainda. Marque “Quero comprar” numa tinta ou leve os tons de um estudo para cá.'
            : 'Nenhuma tinta marcada ainda. Marque o que você tem para misturar com seu estoque.'}
        </p>
      )}
      {paints.length > 0 && (
        <ul className="atelier-paint-list">
          {paints.map((paint) => (
            <li key={paintKey(paint)}>
              <span
                className="atelier-paint-swatch"
                style={{ background: paint.hex }}
                aria-hidden="true"
              />
              <span className="atelier-paint-name">
                <strong>{paint.name}</strong>
                <span>{formatPaintMeta(paint) || paint.hex.toUpperCase()}</span>
              </span>
              {isWishlist ? (
                <>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => {
                      const result = setOwnedPaint(paint, true, {
                        persist: true,
                      });
                      notify(
                        result.ok
                          ? `${paint.name} agora está em Minhas tintas.`
                          : 'Não foi possível atualizar suas tintas.',
                        !result.ok,
                      );
                    }}
                  >
                    Já tenho
                  </button>
                  <button
                    type="button"
                    className="atelier-paint-remove"
                    aria-label={`Tirar ${paint.name} de Quero comprar`}
                    onClick={() => setWishlistPaint(paint, false)}
                  >
                    Tirar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="atelier-paint-remove"
                  aria-label={`Tirar ${paint.name} de Minhas tintas`}
                  onClick={() => setOwnedPaint(paint, false, { persist: true })}
                >
                  Tirar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
