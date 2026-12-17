import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatWishlistExportText,
  mergeWishlistPaintIds,
  readWishlistPaintIds,
  setWishlistPaint,
  wishlistPaintsStorageKey,
} from './use-wishlist-paints';
import {
  addPaintsToBudgetDraft,
  materialCostDraftKey,
  readMaterialCostDraft,
} from './material-cost-draft-store';
import type { CatalogPaint } from '../domain/color/catalog';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k) {
      return map.get(k) ?? null;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(k) {
      map.delete(k);
    },
    setItem(k, value) {
      map.set(k, String(value));
    },
  };
}

const samplePaint: CatalogPaint = {
  brand: 'Vallejo',
  range: 'Model Color',
  code: '70.950',
  name: 'Black',
  hex: '#1c1d1f',
};

describe('use-wishlist-paints', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', { dispatchEvent: vi.fn() });
  });

  it('adds, reads, merges, and removes wishlist paint keys', () => {
    localStorage.removeItem(wishlistPaintsStorageKey);
    expect(readWishlistPaintIds()).toEqual([]);

    setWishlistPaint(samplePaint, true);
    expect(readWishlistPaintIds()).toHaveLength(1);

    mergeWishlistPaintIds(['["Acrilex","Fosca","505"]']);
    expect(readWishlistPaintIds()).toHaveLength(2);

    setWishlistPaint(samplePaint, false);
    expect(readWishlistPaintIds()).toEqual(['["Acrilex","Fosca","505"]']);
  });

  it('formats a readable shopping list and sends unique paints to budget draft', async () => {
    const out = formatWishlistExportText([samplePaint]);
    expect(out).toContain('Black');
    expect(out).toContain('70.950');
    expect(out).toContain('#1C1D1F');

    localStorage.removeItem(materialCostDraftKey);
    const added = await addPaintsToBudgetDraft([samplePaint]);
    expect(added).toEqual({ added: 1, estimated: 1 });
    const duplicate = await addPaintsToBudgetDraft([samplePaint]);
    expect(duplicate).toEqual({ added: 0, estimated: 0 });
    const draft = readMaterialCostDraft();
    expect(draft?.materials[0]?.name).toContain('Vallejo · Black (70.950)');
    // Sem preço no catálogo, o valor de referência entra marcado como
    // estimativa editável — nunca como preço silencioso — e a marca
    // sobrevive à leitura do rascunho.
    expect(draft?.materials[0]?.priceEstimate).toBe(true);
  });

  it('usa preço real quando o catálogo fornece, sem marca de estimativa', async () => {
    localStorage.removeItem(materialCostDraftKey);
    const result = await addPaintsToBudgetDraft([
      { ...samplePaint, price: '31,50', packageSize: '18' },
    ]);
    expect(result).toEqual({ added: 1, estimated: 0 });
    const entry = readMaterialCostDraft()?.materials[0];
    expect(entry?.price).toBe('31,50');
    expect(entry?.packageSize).toBe('18');
    expect(entry?.priceEstimate).toBeUndefined();
  });
});
