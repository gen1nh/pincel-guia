import { useMemo, useSyncExternalStore } from 'react';
import {
  formatPaintMeta,
  paintKey,
  type CatalogPaint,
} from '../domain/color/catalog';
import {
  dedupeStrings,
  dispatchStoreChange,
  migratePaintIds,
  ownedPaintsChangeEvent,
  ownedPaintsSessionKey,
  ownedPaintsStorageKey,
  parseStringArray,
  readStringList,
  stringListSnapshot,
  subscribeToStore,
  wishlistPaintsChangeEvent,
  wishlistPaintsStorageKey,
  writeStringList,
  type PaintIdMigration,
  type StorageWriteResult,
} from './local-string-list';

export { wishlistPaintsStorageKey };

export type WishlistWriteResult = StorageWriteResult & {
  /** True when marking wanted removed the paint from "Tenho". */
  removedFromOwned: boolean;
};

function snapshot() {
  return stringListSnapshot('local', wishlistPaintsStorageKey);
}

function subscribe(callback: () => void) {
  return subscribeToStore([wishlistPaintsChangeEvent], callback);
}

export function useWishlistPaints() {
  const raw = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => new Set(parseStringArray(raw)), [raw]);
}

export function readWishlistPaintIds(): string[] {
  return readStringList('local', wishlistPaintsStorageKey);
}

/** Low-level write used by the owned store to enforce exclusivity. */
export function writeWishlistPaintIds(
  ids: readonly string[],
): StorageWriteResult {
  const result = writeStringList(
    'local',
    wishlistPaintsStorageKey,
    dedupeStrings(ids),
  );
  if (result.ok) dispatchStoreChange(wishlistPaintsChangeEvent);
  return result;
}

/**
 * Backup import merge. Keeps the plain `string[]` format and does not
 * enforce Tenho/Quero exclusivity on its own: a backup that lists a
 * paint in both sections is reconciled (owned wins) by
 * `migrateAllPaintSelections` once the catalog is available, so the
 * import itself never silently drops an entry.
 */
export function mergeWishlistPaintIds(
  incoming: readonly string[],
): StorageWriteResult {
  return writeWishlistPaintIds([...readWishlistPaintIds(), ...incoming]);
}

/**
 * Mark/unmark "Quero comprar". Marking is exclusive with "Tenho":
 * the paint leaves both the saved and the session owned lists. If
 * that cleanup cannot be written, everything is rolled back so the
 * paint never ends up in both lists or in neither.
 */
export function setWishlistPaintId(
  id: string,
  wanted: boolean,
): WishlistWriteResult {
  const ids = new Set(readWishlistPaintIds());
  if (wanted) ids.add(id);
  else ids.delete(id);
  const result = writeWishlistPaintIds([...ids]);
  if (!result.ok || !wanted) {
    return { ...result, removedFromOwned: false };
  }
  const savedOwned = readStringList('local', ownedPaintsStorageKey);
  const sessionOwned = readStringList('session', ownedPaintsSessionKey);
  const removedFromOwned = savedOwned.includes(id) || sessionOwned.includes(id);
  if (!removedFromOwned) return { ok: true, removedFromOwned: false };
  const cleanups: StorageWriteResult[] = [];
  if (savedOwned.includes(id)) {
    cleanups.push(
      writeStringList(
        'local',
        ownedPaintsStorageKey,
        savedOwned.filter((item) => item !== id),
      ),
    );
  }
  if (sessionOwned.includes(id)) {
    cleanups.push(
      writeStringList(
        'session',
        ownedPaintsSessionKey,
        sessionOwned.filter((item) => item !== id),
      ),
    );
  }
  const failed = cleanups.find((cleanup) => !cleanup.ok);
  if (failed) {
    // Best-effort restore so a partial cleanup loses nothing.
    writeStringList('local', ownedPaintsStorageKey, savedOwned);
    writeStringList('session', ownedPaintsSessionKey, sessionOwned);
    dispatchStoreChange(ownedPaintsChangeEvent);
    writeWishlistPaintIds(readWishlistPaintIds().filter((item) => item !== id));
    return { ...failed, removedFromOwned: false };
  }
  dispatchStoreChange(ownedPaintsChangeEvent);
  return { ok: true, removedFromOwned: true };
}

export function setWishlistPaint(
  paint: CatalogPaint,
  wanted: boolean,
): WishlistWriteResult {
  return setWishlistPaintId(paintKey(paint), wanted);
}

export function toggleWishlistPaint(
  paint: CatalogPaint,
): WishlistWriteResult & { wanted: boolean } {
  const wanted = !readWishlistPaintIds().includes(paintKey(paint));
  return { ...setWishlistPaint(paint, wanted), wanted };
}

/** Migrate legacy wishlist keys to stable ids, preserving unknowns. */
export function migrateWishlistPaintIds(
  catalog: readonly CatalogPaint[],
): StorageWriteResult & { migration: PaintIdMigration } {
  const migration = migratePaintIds(readWishlistPaintIds(), catalog);
  if (!migration.changed) return { ok: true, migration };
  const result = writeWishlistPaintIds(migration.ids);
  return { ...result, migration };
}

export function formatWishlistExportText(
  items: readonly CatalogPaint[],
): string {
  return items
    .map((paint) => {
      const meta = formatPaintMeta(paint);
      return `- ${paint.name}${meta ? ` (${meta})` : ''} · ${paint.hex.toUpperCase()}`;
    })
    .join('\n');
}
