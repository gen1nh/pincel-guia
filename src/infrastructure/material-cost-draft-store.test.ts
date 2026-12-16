import { beforeEach, describe, expect, it } from 'vitest';
import {
  emptyMaterialCostDraft,
  isSameArchivedProposal,
  proposalDefaults,
  type ArchivedProposal,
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

describe('isSameArchivedProposal', () => {
  const base: ArchivedProposal = {
    pieces: 2,
    total: 100,
    batch: '2',
    materials: [
      {
        id: 1,
        name: 'Resina',
        unit: 'mL',
        price: '120',
        packageSize: '1000',
        used: '30',
      },
    ],
    proposal: { ...proposalDefaults, client: 'Ana', laborHours: '2' },
    fields: {
      seller: '',
      client: 'Ana',
      project: 'Orc',
      validity: '',
      terms: '',
    },
  };

  it('matches only when pieces, total, texts, materials and proposal all match', () => {
    expect(isSameArchivedProposal(base, { ...base, savedAt: 'x' })).toBe(true);
    // Material ids are local bookkeeping, not content.
    expect(
      isSameArchivedProposal(base, {
        ...base,
        materials: base.materials?.map((item) => ({ ...item, id: 99 })),
      }),
    ).toBe(true);
  });

  it('never treats different supplies as already archived', () => {
    // Same pieces/total/texts, different supplies: the old dedupe dropped
    // this draft without archiving it when reopening a proposal.
    expect(
      isSameArchivedProposal(base, {
        ...base,
        materials: [
          {
            id: 1,
            name: 'Primer',
            unit: 'mL',
            price: '60',
            packageSize: '500',
            used: '15',
          },
        ],
      }),
    ).toBe(false);
    expect(
      isSameArchivedProposal(base, {
        ...base,
        materials: base.materials?.map((item) => ({ ...item, used: '60' })),
      }),
    ).toBe(false);
    expect(isSameArchivedProposal(base, { ...base, materials: [] })).toBe(
      false,
    );
  });

  it('never treats different production costs or legacy entries as archived', () => {
    expect(
      isSameArchivedProposal(base, {
        ...base,
        proposal: { ...base.proposal, laborHours: '5' },
      }),
    ).toBe(false);
    // Legacy archive entries without materials/proposal cannot prove the
    // current draft is the same work, so they must not swallow it.
    const legacy: ArchivedProposal = {
      pieces: base.pieces,
      total: base.total,
      fields: base.fields,
    };
    expect(isSameArchivedProposal(base, legacy)).toBe(false);
  });
});
