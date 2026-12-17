import { describe, expect, it } from 'vitest';
import {
  isBenchBackupEntry,
  restoreBenchBackupEntries,
  type BenchBackupEntry,
  type RestoredBenchBackup,
} from './bench-photos-store';
import { dataUrlToBlob } from './file-io';

describe('bench-photos-store', () => {
  it('validates bench backup entries strictly', () => {
    expect(isBenchBackupEntry({ id: 'rec-1' })).toBe(true);
    expect(
      isBenchBackupEntry({
        id: 'rec-1',
        context: { piece: 'Orc', primer: 'Preto', light: 'Zenital' },
        before: 'data:image/png;base64,AAAA',
      }),
    ).toBe(true);
    expect(isBenchBackupEntry({ id: 123 })).toBe(false);
    expect(
      isBenchBackupEntry({
        id: 'rec-1',
        before: 'data:image/svg+xml;base64,AAAA',
      }),
    ).toBe(false);
    expect(
      isBenchBackupEntry({
        id: 'rec-1',
        context: { piece: 'x'.repeat(101), primer: '', light: '' },
      }),
    ).toBe(false);
  });
});

describe('restoreBenchBackupEntries (import sequencial + rollback)', () => {
  const photo = (mb: number) =>
    `data:image/jpeg;base64,${'A'.repeat(mb * 1024 * 1024)}`;

  function fakeStore(failOnPhotoId?: string) {
    const photos = new Map<string, Blob>([['existing:before', new Blob(['x'])]]);
    const contexts = new Map<string, unknown>();
    const ops = {
      hasContext: async (id: string) => contexts.has(id),
      addContext: async (context: { id: string }) => {
        contexts.set(context.id, context);
      },
      hasPhoto: async (id: string) => photos.has(id),
      addPhoto: async (id: string, file: Blob) => {
        if (id === failOnPhotoId) throw new Error('quota');
        photos.set(id, file);
      },
      removeRestored: async (restored: RestoredBenchBackup) => {
        for (const id of restored.photoIds) photos.delete(id);
        for (const id of restored.contextIds) contexts.delete(id);
      },
    };
    return { photos, contexts, ops };
  }

  it('restaura fotos grandes uma a uma e reporta o que entrou', async () => {
    const { photos, ops } = fakeStore();
    const entries: BenchBackupEntry[] = [0, 1, 2, 3].map((i) => ({
      id: `rec-${i}`,
      before: photo(9),
    }));
    const ids = new Map(entries.map((entry) => [entry.id, entry.id]));
    const restored = await restoreBenchBackupEntries(entries, ids, ops);
    expect(restored.photoIds).toHaveLength(4);
    const total = [...photos.values()].reduce((sum, blob) => sum + blob.size, 0);
    expect(total).toBeGreaterThan(24 * 1024 * 1024);
  });

  it('falha no meio faz rollback do que entrou e preserva o que já existia', async () => {
    const { photos, contexts, ops } = fakeStore('rec-2:before');
    const entries: BenchBackupEntry[] = [0, 1, 2, 3].map((i) => ({
      id: `rec-${i}`,
      context: { piece: 'Orc', primer: 'Preto', light: 'Zenital' },
      before: photo(2),
    }));
    const ids = new Map(entries.map((entry) => [entry.id, entry.id]));
    await expect(restoreBenchBackupEntries(entries, ids, ops)).rejects.toThrow(
      'quota',
    );
    expect([...photos.keys()]).toEqual(['existing:before']);
    expect(contexts.size).toBe(0);
  });

  it('dataUrlToBlob decodifica em lotes sem fetch', () => {
    const blob = dataUrlToBlob(
      `data:image/png;base64,${btoa('pincel-guia'.repeat(1000))}`,
    );
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe('pincel-guia'.repeat(1000).length);
  });
});
