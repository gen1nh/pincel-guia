import { beforeEach, describe, expect, it } from 'vitest';
import {
  emptyMaterialCostDraft,
  isSameArchivedProposal,
  proposalDefaults,
  type ArchivedProposal,
  materialCostDraftKey,
  materialCostRecoveryKey,
  mergeBudgetHistory,
  parseBudgetHistory,
  readBudgetHistory,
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
    proposal: { ...proposalDefaults, client: 'Ana' },
    stages: [
      {
        id: 'paint',
        kind: 'painting',
        label: '',
        enabled: true,
        basis: 'job',
        billing: 'hourly',
        rateKind: 'painting',
        hours: '2',
        rate: '50',
        fixed: '',
        levelRank: 50,
      },
    ],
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
        stages: base.stages?.map((stage) => ({ ...stage, hours: '5' })),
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

describe('budget schema v2 migration and backup', () => {
  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
    });
    Object.defineProperty(globalThis, 'StorageEvent', {
      value: class StorageEvent extends Event {
        constructor(type: string) {
          super(type);
        }
      },
      configurable: true,
    });
    Object.defineProperty(globalThis, 'window', {
      value: { dispatchEvent: () => true },
      configurable: true,
    });
  });

  it('migrates legacy hours/extras without inventing a stage split', () => {
    localStorage.setItem(
      materialCostDraftKey,
      JSON.stringify({
        batch: '2',
        materials: [],
        proposal: {
          ...proposalDefaults,
          seller: 'Ateliê',
          laborHours: '3',
          hourlyRate: '40',
          packaging: '5',
          shipping: '20',
          overhead: '7',
          fee: '10',
          margin: '15',
        },
        presets: [
          {
            id: 1,
            name: 'Resina',
            unit: 'mL',
            price: '120',
            packageSize: '1000',
            used: '85',
          },
        ],
        archive: [
          {
            pieces: 1,
            total: 100,
            fields: {
              seller: 'Ateliê',
              client: 'Ana',
              project: 'Peça',
              validity: '',
              terms: '',
            },
            proposal: {
              ...proposalDefaults,
              quoteLogo: 'data:image/png;base64,abc',
              laborHours: '1',
              hourlyRate: '50',
            },
          },
        ],
      }),
    );
    const restored = readMaterialCostDraft();
    expect(restored?.schemaVersion).toBe(2);
    expect(restored?.stages).toHaveLength(1);
    expect(restored?.stages[0]).toMatchObject({
      kind: 'manual',
      basis: 'job',
      hours: '3',
      rate: '40',
    });
    expect(restored?.work).toMatchObject({
      packaging: '5',
      shipping: '20',
      shippingMode: 'embedded',
      overhead: '7',
      channelPercent: '10',
      margin: '15',
    });
    expect(restored?.proposal.laborHours).toBe('');
    expect(restored?.presets?.[0]?.used).toBe('');
    expect(restored?.proposal.quoteLogo).toBe('data:image/png;base64,abc');
    expect(restored?.archive?.[0]?.proposal?.quoteLogo).toBeUndefined();
    expect(restored?.archive?.[0]?.stages?.[0]?.hours).toBe('1');
  });

  it('round-trips profile in budget history and merges without overwriting rates', async () => {
    const incoming = parseBudgetHistory({
      presets: [],
      archive: [],
      profile: {
        ...emptyMaterialCostDraft.profile,
        paintingRate: '60',
        channels: [
          { id: 'direct', name: 'Direto', percent: '0', fixed: '0', feeOnShipping: false },
        ],
      },
    });
    await mergeBudgetHistory(incoming);
    expect(readBudgetHistory().profile.paintingRate).toBe('60');
    expect(readBudgetHistory().profile.channels).toHaveLength(1);
  });

  it('preserves a future schema instead of downgrading it', async () => {
    const future = JSON.stringify({ schemaVersion: 99, batch: '9' });
    localStorage.setItem(materialCostDraftKey, future);
    expect(readMaterialCostDraft()).toBeUndefined();
    await expect(
      updateMaterialCostDraft((draft) => ({ ...draft, batch: '1' })),
    ).rejects.toThrow('versão mais nova');
    expect(localStorage.getItem(materialCostDraftKey)).toBe(future);
  });
});
