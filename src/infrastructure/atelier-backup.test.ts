import { beforeEach, describe, expect, it } from 'vitest';
import {
  academyLessonsStorageKey,
  academyResumeStorageKey,
  checklistStorageKey,
  isAcademyBackupPayload,
  readAcademyBackup,
  restoreAcademyBackup,
  skillTreeStepsStorageKey,
  skillTreeStorageKey,
} from './academy-progress-store';
import {
  atelierBackupMaxBytes,
  buildAtelierBackupBlob,
  exceedsAtelierBackupLimit,
} from './atelier-backup';
import type { BenchBackupEntry } from './bench-photos-store';
import {
  isStudioPreferencesBackup,
  preferencesStorageKey,
  readPreferencesBackup,
  restorePreferencesBackup,
} from './studio-preferences';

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

describe('atelier backup size limit', () => {
  it('uses one ceiling for export and import so a generated backup restores', () => {
    // Export used to allow 128 MB while import rejected anything above
    // 32 MB: a backup produced by the app itself could not be restored.
    expect(atelierBackupMaxBytes).toBe(128 * 1024 * 1024);
    expect(exceedsAtelierBackupLimit(64 * 1024 * 1024)).toBe(false);
    expect(exceedsAtelierBackupLimit(atelierBackupMaxBytes)).toBe(false);
    expect(exceedsAtelierBackupLimit(atelierBackupMaxBytes + 1)).toBe(true);
  });
});

describe('atelier backup v4 academy & preferences payload', () => {
  beforeEach(() => {
    const storage = createMemoryStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
    });
    if (typeof globalThis.window === 'undefined') {
      Object.defineProperty(globalThis, 'window', {
        value: { dispatchEvent: () => true },
        configurable: true,
      });
    }
  });

  it('validates and roundtrips academy progress, checklist, resume, and preferences', () => {
    localStorage.setItem(
      academyLessonsStorageKey,
      JSON.stringify(['fundamentos/prep']),
    );
    localStorage.setItem(skillTreeStorageKey, JSON.stringify(['preparo']));
    localStorage.setItem(
      skillTreeStepsStorageKey,
      JSON.stringify(['preparo:wash-resin']),
    );
    localStorage.setItem(
      checklistStorageKey,
      JSON.stringify(['Pincel fino n. 2']),
    );
    localStorage.setItem(academyResumeStorageKey, 'fundamentos/prep');
    localStorage.setItem(
      preferencesStorageKey,
      JSON.stringify({
        language: 'en',
        textScale: '112',
        highContrast: true,
        wideSpacing: false,
        reducedMotion: 'reduce',
        soundEnabled: false,
      }),
    );

    const academy = readAcademyBackup();
    const prefs = readPreferencesBackup();
    expect(isAcademyBackupPayload(academy)).toBe(true);
    expect(isStudioPreferencesBackup(prefs)).toBe(true);
    expect(isAcademyBackupPayload({ lessons: 'bad' })).toBe(false);
    expect(isStudioPreferencesBackup(null)).toBe(false);

    localStorage.clear();
    restoreAcademyBackup(academy);
    restorePreferencesBackup(prefs);

    expect(JSON.parse(localStorage.getItem(academyLessonsStorageKey)!)).toEqual(
      ['fundamentos/prep'],
    );
    expect(JSON.parse(localStorage.getItem(skillTreeStorageKey)!)).toEqual([
      'preparo',
    ]);
    expect(JSON.parse(localStorage.getItem(skillTreeStepsStorageKey)!)).toEqual(
      ['preparo:wash-resin'],
    );
    expect(JSON.parse(localStorage.getItem(checklistStorageKey)!)).toEqual([
      'Pincel fino n. 2',
    ]);
    expect(localStorage.getItem(academyResumeStorageKey)).toBe(
      'fundamentos/prep',
    );
    expect(readPreferencesBackup()).toEqual(prefs);
  });
});

describe('atelier backup grande (>32 MB, sintético)', () => {
  const photo = (mb: number) =>
    `data:image/jpeg;base64,${'A'.repeat(mb * 1024 * 1024)}`;

  async function* benchEntries(count: number, mbEach: number) {
    for (let i = 0; i < count; i += 1) {
      yield {
        id: `rec-${i}`,
        before: photo(mbEach),
      } satisfies BenchBackupEntry;
    }
  }

  it('exporta payload >32 MB em partes e relê íntegro', async () => {
    const blob = await buildAtelierBackupBlob(
      {
        recipes: [{ id: 'rec-0' }],
        ownedPaints: [],
        wishlistPaints: [],
        budget: { presets: [], archive: [] },
        academy: undefined,
        preferences: undefined,
      },
      benchEntries(5, 9),
    );
    expect(blob.size).toBeGreaterThan(32 * 1024 * 1024);
    expect(blob.size).toBeLessThan(atelierBackupMaxBytes);
    const parsed = JSON.parse(await blob.text()) as {
      version: number;
      bench: BenchBackupEntry[];
    };
    expect(parsed.version).toBe(4);
    expect(parsed.bench).toHaveLength(5);
    expect(parsed.bench[4]?.before?.length).toBeGreaterThan(9 * 1024 * 1024);
  });

  it('aborta cedo ao passar do teto, sem consumir o restante', async () => {
    let yielded = 0;
    async function* counting() {
      for (let i = 0; i < 10; i += 1) {
        yielded += 1;
        yield { id: `rec-${i}`, before: photo(9) } satisfies BenchBackupEntry;
      }
    }
    await expect(
      buildAtelierBackupBlob(
        {
          recipes: [],
          ownedPaints: [],
          wishlistPaints: [],
          budget: { presets: [], archive: [] },
          academy: undefined,
          preferences: undefined,
        },
        counting(),
        20 * 1024 * 1024,
      ),
    ).rejects.toThrow('backup-too-large');
    expect(yielded).toBeLessThan(10);
  });
});

describe('atelier backup section report helpers', () => {
  it('accepts legacy paint keys and new stable ids, deduped', async () => {
    const { readBackupPaintIds } = await import('./atelier-backup');
    const legacy = JSON.stringify(['Vallejo', 'Model Color', '70.951']);
    expect(
      readBackupPaintIds([legacy, 'vallejo-model-color-70.951', legacy]),
    ).toEqual({
      ids: [legacy, 'vallejo-model-color-70.951'],
      invalidCount: 0,
    });
  });

  it('counts invalid wishlist entries instead of dropping them silently', async () => {
    const { backupReportHasInvalid, readBackupPaintIds } =
      await import('./atelier-backup');
    expect(readBackupPaintIds(['ok-id', 42, '', null])).toEqual({
      ids: ['ok-id'],
      invalidCount: 3,
    });
    expect(readBackupPaintIds('not-a-list')).toBeUndefined();
    expect(
      backupReportHasInvalid([
        { section: 'recipes', status: 'restored', count: 2 },
        { section: 'wishlist', status: 'invalid', count: 1 },
      ]),
    ).toBe(true);
    expect(
      backupReportHasInvalid([
        { section: 'recipes', status: 'restored', count: 2 },
        { section: 'academy', status: 'absent', count: 0 },
      ]),
    ).toBe(false);
  });
});
