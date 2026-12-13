import { beforeEach, describe, expect, it } from 'vitest';
import {
  emptyMaterialCostDraft,
  materialCostDraftKey,
  materialCostRecoveryKey,
  readMaterialCostDraft,
  updateMaterialCostDraft,
} from './material-cost-draft-store';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key) {
      return map.get(key) ?? null;
    },
    key(index) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key) {
      map.delete(key);
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
  };
}

describe('material-cost-draft-store granular recovery', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
  });

  it('recovers valid materials, presets, and archive when one material is invalid', () => {
    localStorage.setItem(
      materialCostDraftKey,
      JSON.stringify({
        batch: '3',
        materials: [
          {
            id: 1,
            name: 'Resina',
            unit: 'mL',
            price: '120',
            packageSize: '1000',
            used: '30',
          },
          { id: -5, name: 'Corrompido', unit: 'bad', price: 10 },
        ],
        presets: [
          {
            id: 10,
            name: 'Verniz',
            unit: 'mL',
            price: '25',
            packageSize: '100',
            used: '5',
          },
        ],
        archive: [
          {
            pieces: 2,
            total: 90,
            fields: {
              seller: 'Ateliê',
              client: 'Ana',
              project: 'Orc',
              validity: '7 dias',
              terms: '',
            },
          },
        ],
        proposal: { ...emptyMaterialCostDraft.proposal, seller: 'Ateliê' },
      }),
    );

    const restored = readMaterialCostDraft();
    expect(restored).toBeDefined();
    expect(restored?.batch).toBe('3');
    expect(restored?.materials).toHaveLength(1);
    expect(restored?.materials[0]?.name).toBe('Resina');
    expect(restored?.presets).toHaveLength(1);
    expect(restored?.archive).toHaveLength(1);
    expect(restored?.proposal.seller).toBe('Ateliê');
    expect(localStorage.getItem(materialCostRecoveryKey)).not.toBeNull();
  });

  it('does not discard archived proposals when saving a new field after partial corruption', async () => {
    localStorage.setItem(
      materialCostDraftKey,
      JSON.stringify({
        batch: '1',
        materials: [{ id: 'bad' }],
        archive: [
          {
            pieces: 1,
            total: 50,
            fields: {
              seller: 'A',
              client: 'B',
              project: 'P',
              validity: '',
              terms: '',
            },
          },
        ],
      }),
    );

    const next = await updateMaterialCostDraft((draft) => ({
      ...draft,
      batch: '4',
    }));

    expect(next.batch).toBe('4');
    expect(next.archive).toHaveLength(1);
  });
});
