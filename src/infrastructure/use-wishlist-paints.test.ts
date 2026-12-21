import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  legacyPaintKey,
  paintKey,
  type CatalogPaint,
} from '../domain/color/catalog';
import {
  formatWishlistExportText,
  mergeWishlistPaintIds,
  readWishlistPaintIds,
  setWishlistPaint,
} from './use-wishlist-paints';
import {
  addCustomPaint,
  readPaintSelectionMode,
  mergeOwnedPaintIds,
  migrateAllPaintSelections,
  readOwnedPaintIds,
  readSavedOwnedPaintIds,
  readSessionOwnedPaintIds,
  removeCustomPaint,
  saveCustomPaint,
  saveSessionSelection,
  setOwnedPaint,
  readEffectiveCustomPaints,
} from './use-owned-paints';
import {
  customPaintsSessionKey,
  customPaintsStorageKey,
  ownedPaintsSessionKey,
  ownedPaintsStorageKey,
  wishlistPaintsStorageKey,
} from './local-string-list';
import { loadCatalog, resetCatalogCache } from './catalog-loader';
import {
  addPaintsToBudgetDraft,
  materialCostDraftKey,
  readMaterialCostDraft,
} from './material-cost-draft-store';
import {
  isHeicFile,
  readCanvasSample,
} from '../features/color-tools/canvas-sample';

const samplePaint: CatalogPaint = {
  name: 'Abaddon Black',
  brand: 'Citadel',
  range: 'Base',
  code: '21-25',
  hex: '#231f20',
};

function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, value),
  } as Storage;
}

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage());
  vi.stubGlobal('sessionStorage', memoryStorage());
  vi.stubGlobal('window', { dispatchEvent: vi.fn() });
  resetCatalogCache();
});

describe('formatWishlistExportText', () => {
  it('monta lista de compras com marca, código e hex', () => {
    const text = formatWishlistExportText([samplePaint]);
    expect(text).toContain('Abaddon Black');
    expect(text).toContain('Citadel');
    expect(text).toContain('21-25');
    expect(text).toContain('#231F20');
  });

  it('envia tintas únicas ao rascunho de orçamento como estimativa', async () => {
    const vallejo: CatalogPaint = {
      brand: 'Vallejo',
      range: 'Model Color',
      code: '70.950',
      name: 'Black',
      hex: '#1c1d1f',
    };
    localStorage.removeItem(materialCostDraftKey);
    const added = await addPaintsToBudgetDraft([vallejo]);
    expect(added).toEqual({ added: 1, estimated: 1 });
    const duplicate = await addPaintsToBudgetDraft([vallejo]);
    expect(duplicate).toEqual({ added: 0, estimated: 0 });
    const draft = readMaterialCostDraft();
    expect(draft?.materials[0]?.name).toContain('Vallejo · Black (70.950)');
    // Sem preço no catálogo, o valor de referência entra marcado como
    // estimativa editável — nunca como preço silencioso.
    expect(draft?.materials[0]?.priceEstimate).toBe(true);
  });

  it('usa preço real quando o catálogo fornece, sem marca de estimativa', async () => {
    const vallejo: CatalogPaint = {
      brand: 'Vallejo',
      range: 'Model Color',
      code: '70.950',
      name: 'Black',
      hex: '#1c1d1f',
    };
    localStorage.removeItem(materialCostDraftKey);
    const result = await addPaintsToBudgetDraft([
      { ...vallejo, price: '31,50', packageSize: '18' },
    ]);
    expect(result).toEqual({ added: 1, estimated: 0 });
    const entry = readMaterialCostDraft()?.materials[0];
    expect(entry?.price).toBe('31,50');
    expect(entry?.packageSize).toBe('18');
    expect(entry?.priceEstimate).toBeUndefined();
  });

  it('tinta própria sem marca não ganha separador pendurado no nome', async () => {
    localStorage.removeItem(materialCostDraftKey);
    const result = await addPaintsToBudgetDraft([
      { brand: '', name: 'Azul do ateliê', range: 'Metallic' },
    ]);
    expect(result.added).toBe(1);
    expect(readMaterialCostDraft()?.materials[0]?.name).toBe(
      'Azul do ateliê (Metallic)',
    );
  });
});

describe('merge de backup', () => {
  it('une ids sem duplicar e ignora valores inválidos', () => {
    mergeWishlistPaintIds([paintKey(samplePaint)]);
    const result = mergeWishlistPaintIds([
      paintKey(samplePaint),
      'outro-id',
      42 as unknown as string,
      '',
    ]);
    expect(result.ok).toBe(true);
    expect(readWishlistPaintIds()).toEqual([paintKey(samplePaint), 'outro-id']);
  });

  it('owned aceita string[] legado do backup', () => {
    const result = mergeOwnedPaintIds([
      legacyPaintKey(samplePaint),
      null as unknown as string,
    ]);
    expect(result.ok).toBe(true);
    expect(readSavedOwnedPaintIds()).toEqual([legacyPaintKey(samplePaint)]);
  });
});

describe('exclusividade Tenho x Quero comprar', () => {
  it('marcar Tenho remove de Quero comprar', () => {
    setWishlistPaint(samplePaint, true);
    const result = setOwnedPaint(samplePaint, true, { persist: false });
    expect(result.ok).toBe(true);
    expect(result.removedFromWishlist).toBe(true);
    expect(readWishlistPaintIds()).toEqual([]);
    expect(readSessionOwnedPaintIds()).toEqual([paintKey(samplePaint)]);
  });

  it('marcar Quero comprar remove de Tenho', () => {
    setOwnedPaint(samplePaint, true, { persist: false });
    const result = setWishlistPaint(samplePaint, true);
    expect(result.ok).toBe(true);
    expect(result.removedFromOwned).toBe(true);
    expect(readOwnedPaintIds()).toEqual([]);
    expect(readWishlistPaintIds()).toEqual([paintKey(samplePaint)]);
  });
});

describe('sessão vs salvar neste navegador', () => {
  it('padrão é só agora; salvar move para o navegador em string[]', () => {
    expect(readPaintSelectionMode()).toBe('session');
    setOwnedPaint(samplePaint, true, { persist: false });
    expect(readSavedOwnedPaintIds()).toEqual([]);
    expect(readOwnedPaintIds()).toEqual([paintKey(samplePaint)]);
    expect(
      JSON.parse(sessionStorage.getItem(ownedPaintsSessionKey) ?? '[]'),
    ).toEqual([paintKey(samplePaint)]);

    expect(saveSessionSelection().ok).toBe(true);
    expect(readSavedOwnedPaintIds()).toEqual([paintKey(samplePaint)]);
    expect(readSessionOwnedPaintIds()).toEqual([]);
    expect(
      JSON.parse(localStorage.getItem(ownedPaintsStorageKey) ?? '[]'),
    ).toEqual([paintKey(samplePaint)]);
    expect(readPaintSelectionMode()).toBe('saved');
  });
});

describe('tinta personalizada', () => {
  it('nasce na sessão, salva sob demanda e remove junto da seleção', () => {
    const added = addCustomPaint(
      {
        name: 'Azul sem rótulo',
        hex: '#3366aa',
        kind: 'standard',
        strength: 1.2,
      },
      { persist: false },
    );
    expect(added.ok).toBe(true);
    if (!added.ok || !added.paint) return;
    expect(
      JSON.parse(sessionStorage.getItem(customPaintsSessionKey) ?? '[]'),
    ).toHaveLength(1);
    expect(localStorage.getItem(customPaintsStorageKey)).toBeNull();
    expect(readEffectiveCustomPaints()).toHaveLength(1);
    expect(readOwnedPaintIds()).toContain(added.paint.id);

    expect(saveCustomPaint(added.paint.id).ok).toBe(true);
    expect(
      JSON.parse(localStorage.getItem(customPaintsStorageKey) ?? '[]'),
    ).toHaveLength(1);
    expect(readSavedOwnedPaintIds()).toContain(added.paint.id);

    expect(removeCustomPaint(added.paint.id).ok).toBe(true);
    expect(readEffectiveCustomPaints()).toEqual([]);
    expect(readOwnedPaintIds()).not.toContain(added.paint.id);
  });

  it('valida nome, HEX e força sem gravar nada', () => {
    expect(
      addCustomPaint(
        { name: ' ', hex: '#3366aa', kind: 'standard' },
        { persist: false },
      ),
    ).toMatchObject({ ok: false, errorField: 'name' });
    expect(
      addCustomPaint(
        { name: 'X', hex: 'azul', kind: 'standard' },
        { persist: false },
      ),
    ).toMatchObject({ ok: false, errorField: 'hex' });
    expect(
      addCustomPaint(
        { name: 'X', hex: '#3366aa', kind: 'standard', strength: 9 },
        { persist: false },
      ),
    ).toMatchObject({ ok: false, errorField: 'strength' });
    expect(readEffectiveCustomPaints()).toEqual([]);
  });
});

describe('migração legada sem perda', () => {
  it('migra chave única, preserva desconhecido e Tenho vence', () => {
    const catalogPaint = { ...samplePaint, id: 'paint-black' };
    localStorage.setItem(
      ownedPaintsStorageKey,
      JSON.stringify([
        legacyPaintKey(catalogPaint),
        'unknown-from-newer-backup',
      ]),
    );
    localStorage.setItem(
      wishlistPaintsStorageKey,
      JSON.stringify([legacyPaintKey(catalogPaint)]),
    );
    const result = migrateAllPaintSelections([catalogPaint]);
    expect(result.ok).toBe(true);
    expect(result.unresolvedIds).toContain('unknown-from-newer-backup');
    expect(readSavedOwnedPaintIds()).toContain('paint-black');
    expect(readSavedOwnedPaintIds()).toContain('unknown-from-newer-backup');
    expect(readWishlistPaintIds()).toEqual([]);
  });

  it('chave legada ambígua é preservada, nunca adivinhada', () => {
    const a = { ...samplePaint, id: 'paint-a', hex: '#111111' };
    const b = { ...samplePaint, id: 'paint-b', hex: '#222222' };
    localStorage.setItem(
      ownedPaintsStorageKey,
      JSON.stringify([legacyPaintKey(a)]),
    );
    const result = migrateAllPaintSelections([a, b]);
    expect(result.ok).toBe(true);
    expect(result.ambiguousIds).toContain(legacyPaintKey(a));
    expect(readSavedOwnedPaintIds()).toEqual([legacyPaintKey(a)]);
  });
});

describe('falha de storage tipada', () => {
  it('quota retorna erro sem lançar', () => {
    const failing = memoryStorage();
    failing.setItem = () => {
      throw new DOMException('quota', 'QuotaExceededError');
    };
    vi.stubGlobal('localStorage', failing);
    expect(setOwnedPaint(samplePaint, true)).toMatchObject({
      ok: false,
      error: 'quota',
      persisted: 'none',
    });
    expect(setWishlistPaint(samplePaint, true)).toMatchObject({
      ok: false,
      error: 'quota',
    });
  });
});

describe('catalog loader', () => {
  it('retry, quarentena de linha inválida e cache', async () => {
    const chunk = {
      brand: 'Citadel',
      source: 'test',
      rows: [
        ['Abaddon Black', 'Base', '21-25', '#231f20'],
        ['Quebrada', 'Base', '00', 'nao-e-hex'],
      ],
    };
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({
        ok: true,
        json: async () => [chunk],
      });
    vi.stubGlobal('fetch', fetchMock);
    const result = await loadCatalog({ retries: 1, timeoutMs: 1000 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(result.paints).toHaveLength(1);
    expect(result.rejectedCount).toBe(1);
    const cached = await loadCatalog();
    expect(cached).toBe(result);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('timeout aborta e rejeita', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('aborted', 'AbortError')),
            );
          }),
      ),
    );
    await expect(
      loadCatalog({ url: '/catalog.json', retries: 0, timeoutMs: 5 }),
    ).rejects.toThrow(/timed out/i);
  });
});

describe('amostragem de canvas', () => {
  function fakeCanvas(pixels: number[][]) {
    const data = new Uint8ClampedArray(3 * 3 * 4);
    pixels.forEach((pixel, index) => data.set(pixel, index * 4));
    const canvas = { width: 3, height: 3 } as HTMLCanvasElement;
    const ctx = {
      getImageData: () => ({ data, width: 3, height: 3 }),
    } as unknown as CanvasRenderingContext2D;
    return { canvas, ctx };
  }

  it('área 3x3 ignora brilho e transparente', () => {
    const base = [100, 50, 25, 255];
    const { canvas, ctx } = fakeCanvas([
      base,
      base,
      base,
      base,
      [255, 255, 255, 255],
      base,
      base,
      base,
      [0, 0, 0, 0],
    ]);
    const sample = readCanvasSample(ctx, canvas, 1, 1, 'area');
    expect(sample.hex).toBe('#643219');
    expect(sample.sampleCount).toBe(8);
  });

  it('ponto transparente não inventa cinza', () => {
    const { canvas, ctx } = fakeCanvas(
      Array.from({ length: 9 }, () => [0, 0, 0, 0]),
    );
    expect(readCanvasSample(ctx, canvas, 1, 1, 'point')).toEqual({
      hex: null,
      transparent: true,
      sampleCount: 0,
    });
  });

  it('detecta HEIC por extensão e MIME', () => {
    expect(isHeicFile(new File([], 'foto.HEIC', { type: '' }))).toBe(true);
    expect(isHeicFile(new File([], 'foto', { type: 'image/heif' }))).toBe(true);
    expect(isHeicFile(new File([], 'foto.jpg', { type: 'image/jpeg' }))).toBe(
      false,
    );
  });
});
