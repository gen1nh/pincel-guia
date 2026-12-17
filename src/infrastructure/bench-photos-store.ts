import Dexie, { type EntityTable } from 'dexie';
import { blobToDataUrl, dataUrlToBlob } from './file-io';

export type BenchPhoto = { id: string; file: Blob };
export type BenchContext = {
  id: string;
  piece: string;
  primer: string;
  light: string;
};

const db = new Dexie('pincel-guia-bench') as Dexie & {
  photos: EntityTable<BenchPhoto, 'id'>;
  context: EntityTable<BenchContext, 'id'>;
};
db.version(1).stores({ photos: 'id' });
db.version(2).stores({ context: 'id' });

export async function readBenchPhoto(id: string): Promise<Blob | undefined> {
  const entry = await db.photos.get(id);
  return entry?.file;
}

export async function saveBenchPhoto(id: string, file?: File): Promise<void> {
  if (file) await db.photos.put({ id, file });
  else await db.photos.delete(id);
}

export async function readBenchContext(
  recipeId: string,
): Promise<BenchContext | undefined> {
  return db.context.get(recipeId);
}

export async function saveBenchContext(context: BenchContext): Promise<void> {
  await db.context.put(context);
}

export async function deleteBenchPhotos(recipeId: string) {
  await db.transaction('rw', db.photos, db.context, async () => {
    await db.photos.bulkDelete([`${recipeId}:before`, `${recipeId}:after`]);
    await db.context.delete(recipeId);
  });
}

export type BenchBackupEntry = {
  id: string;
  context?: Omit<BenchContext, 'id'>;
  before?: string;
  after?: string;
};

/**
 * Yields bench backup entries one recipe at a time, converting a single
 * photo to data URL at a time. Export used to bulk-read every photo and
 * convert them all with Promise.all before stringifying the backup.
 */
export async function* streamBenchBackup(
  ids: string[],
): AsyncGenerator<BenchBackupEntry> {
  for (const id of ids) {
    const [context, before, after] = await Promise.all([
      db.context.get(id),
      db.photos.get(`${id}:before`),
      db.photos.get(`${id}:after`),
    ]);
    if (!context && !before && !after) continue;
    yield {
      id,
      context: context
        ? {
            piece: context.piece,
            primer: context.primer,
            light: context.light,
          }
        : undefined,
      before: before ? await blobToDataUrl(before.file) : undefined,
      after: after ? await blobToDataUrl(after.file) : undefined,
    };
  }
}

export async function readBenchBackup(ids: string[]) {
  const entries: BenchBackupEntry[] = [];
  for await (const entry of streamBenchBackup(ids)) entries.push(entry);
  return entries;
}

export function isBenchBackupEntry(value: unknown): value is BenchBackupEntry {
  if (!value || typeof value !== 'object') return false;
  const { id, context, before, after } = value as Partial<BenchBackupEntry>;
  return (
    typeof id === 'string' &&
    (context === undefined ||
      Boolean(
        context &&
        [context.piece, context.primer, context.light].every(
          (text) => typeof text === 'string' && text.length <= 100,
        ),
      )) &&
    [before, after].every(
      (image) =>
        image === undefined ||
        (typeof image === 'string' &&
          image.length <= 11_190_000 &&
          /^data:image\/(jpeg|png|webp);base64,[\w+/]+={0,2}$/.test(image)),
    )
  );
}

export type RestoredBenchBackup = {
  photoIds: string[];
  contextIds: string[];
};

export type BenchRestoreOps = {
  hasContext: (id: string) => Promise<boolean>;
  addContext: (context: BenchContext) => Promise<void>;
  hasPhoto: (id: string) => Promise<boolean>;
  addPhoto: (id: string, file: Blob) => Promise<void>;
  removeRestored: (restored: RestoredBenchBackup) => Promise<void>;
};

/**
 * Restores bench contexts/photos that do not exist yet, one entry at a
 * time: convert that entry's photos, write them, release, next. The
 * previous version converted every data URL to Blob with Promise.all
 * before writing anything, so a near-128 MB backup held all photos as
 * strings and blobs simultaneously. On failure it rolls back exactly
 * what it added; if the rollback itself fails, the restored ids ride
 * along on the error (`restoredBench`) so the caller can retry.
 */
export async function restoreBenchBackupEntries(
  entries: BenchBackupEntry[],
  ids: Map<string, string>,
  ops: BenchRestoreOps,
): Promise<RestoredBenchBackup> {
  const restored: RestoredBenchBackup = { photoIds: [], contextIds: [] };
  try {
    for (const entry of entries) {
      const destination = ids.get(entry.id);
      if (!destination) continue;
      const before = entry.before ? dataUrlToBlob(entry.before) : undefined;
      const after = entry.after ? dataUrlToBlob(entry.after) : undefined;
      if (entry.context && !(await ops.hasContext(destination))) {
        await ops.addContext({ ...entry.context, id: destination });
        restored.contextIds.push(destination);
      }
      for (const [suffix, file] of [
        ['before', before],
        ['after', after],
      ] as const) {
        const id = `${destination}:${suffix}`;
        if (file && !(await ops.hasPhoto(id))) {
          await ops.addPhoto(id, file);
          restored.photoIds.push(id);
        }
      }
    }
  } catch (error) {
    try {
      await ops.removeRestored(restored);
    } catch {
      if (error && typeof error === 'object') {
        (error as { restoredBench?: RestoredBenchBackup }).restoredBench =
          restored;
      }
    }
    throw error;
  }
  return restored;
}

export async function restoreBenchBackup(
  entries: BenchBackupEntry[],
  ids: Map<string, string>,
): Promise<RestoredBenchBackup> {
  return restoreBenchBackupEntries(entries, ids, {
    hasContext: async (id) => Boolean(await db.context.get(id)),
    addContext: async (context) => {
      await db.context.add(context);
    },
    hasPhoto: async (id) => Boolean(await db.photos.get(id)),
    addPhoto: async (id, file) => {
      await db.photos.add({ id, file });
    },
    removeRestored: removeRestoredBenchBackup,
  });
}

/** Undoes a restoreBenchBackup call, deleting only what it added. */
export async function removeRestoredBenchBackup(
  restored: RestoredBenchBackup,
) {
  await db.transaction('rw', db.photos, db.context, async () => {
    await db.photos.bulkDelete(restored.photoIds);
    await db.context.bulkDelete(restored.contextIds);
  });
}
