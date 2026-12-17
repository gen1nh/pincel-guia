import Dexie, { type EntityTable } from 'dexie';
import { blobToDataUrl } from './file-io';

type BenchPhoto = { id: string; file: Blob };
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

export async function saveBenchPhoto(id: string, file: Blob): Promise<void> {
  await db.photos.put({ id, file });
}

export async function deleteBenchPhoto(id: string): Promise<void> {
  await db.photos.delete(id);
}

export async function readBenchContext(
  recipeId: string,
): Promise<BenchContext | undefined> {
  return db.context.get(recipeId);
}

export async function saveBenchContext(context: BenchContext): Promise<void> {
  await db.context.put(context);
}

export async function deleteBenchPhotos(recipeId: string): Promise<void> {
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

export async function readBenchBackup(ids: string[]) {
  const [contexts, photos] = await Promise.all([
    db.context.bulkGet(ids),
    db.photos.bulkGet(ids.flatMap((id) => [`${id}:before`, `${id}:after`])),
  ]);
  const entries = await Promise.all(
    ids.map(async (id, index): Promise<BenchBackupEntry> => {
      const context = contexts[index];
      const before = photos[index * 2];
      const after = photos[index * 2 + 1];
      return {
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
    }),
  );
  return entries.filter(
    ({ context, before, after }) => context || before || after,
  );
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

/**
 * Restores bench contexts/photos that do not exist yet and reports exactly
 * what was added, so a failed backup import can roll the Dexie writes back
 * instead of leaving partial photos behind. A failure inside the Dexie
 * transaction aborts it, so nothing is added in that case.
 */
export async function restoreBenchBackup(
  entries: BenchBackupEntry[],
  ids: Map<string, string>,
): Promise<RestoredBenchBackup> {
  const imported = await Promise.all(
    entries.map(async (entry) => ({
      ...entry,
      destination: ids.get(entry.id),
      before: entry.before
        ? await fetch(entry.before).then((result) => result.blob())
        : undefined,
      after: entry.after
        ? await fetch(entry.after).then((result) => result.blob())
        : undefined,
    })),
  );
  const restored: RestoredBenchBackup = { photoIds: [], contextIds: [] };
  await db.transaction('rw', db.photos, db.context, async () => {
    for (const { destination, before, after, context } of imported) {
      if (!destination) continue;
      if (context && !(await db.context.get(destination))) {
        await db.context.add({ ...context, id: destination });
        restored.contextIds.push(destination);
      }
      for (const [suffix, file] of [
        ['before', before],
        ['after', after],
      ] as const) {
        const id = `${destination}:${suffix}`;
        if (file && !(await db.photos.get(id))) {
          await db.photos.add({ id, file });
          restored.photoIds.push(id);
        }
      }
    }
  });
  return restored;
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
