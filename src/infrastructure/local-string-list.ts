import {
  resolveLegacyPaintIds,
  type CatalogPaint,
} from '../domain/color/catalog';

/**
 * Shared persistence core for the paint-selection stores (owned /
 * wishlist / session selection / custom paints).
 *
 * Every write returns a typed result instead of throwing: quota and
 * private-mode failures must reach the UI as feedback, never as a
 * silent no-op or an unhandled exception. The on-disk format for the
 * owned/wishlist lists stays a plain JSON `string[]` so existing
 * Atelier backups keep importing and exporting unchanged.
 */

export type StorageKind = 'local' | 'session';

/**
 * Paint-selection storage keys. They live in the shared core so both
 * stores can enforce Tenho/Quero exclusivity against each other's
 * lists without a circular import. The local keys are the historical
 * backup-compatible ones; session keys hold the "só agora" selection
 * that is never persisted unless the person chooses to save it.
 */
export const ownedPaintsStorageKey = 'minipaint:owned-paints:v1';
export const ownedPaintsSessionKey = 'minipaint:owned-paints:session:v1';
export const wishlistPaintsStorageKey = 'minipaint:wishlist-paints:v1';
export const customPaintsStorageKey = 'minipaint:custom-paints:v1';
export const customPaintsSessionKey = 'minipaint:custom-paints:session:v1';
export const paintSelectionModeKey = 'minipaint:paint-selection-mode:v1';
export const ownedPaintsChangeEvent = 'owned-paints-change';
export const wishlistPaintsChangeEvent = 'wishlist-paints-change';
export const customPaintsChangeEvent = 'custom-paints-change';
export const paintSelectionModeChangeEvent = 'paint-selection-mode-change';

export type StorageWriteResult =
  | { ok: true }
  | {
      ok: false;
      error: 'unavailable' | 'quota' | 'unknown';
      message: string;
    };

export const storageWriteOk: StorageWriteResult = { ok: true };

export function storageWriteFailure(error: unknown): StorageWriteResult {
  const name =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name: unknown }).name)
      : '';
  const message =
    error instanceof Error ? error.message : 'Storage write failed';
  if (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(message)
  ) {
    return { ok: false, error: 'quota', message };
  }
  if (name === 'SecurityError' || /denied|unavailable/i.test(message)) {
    return { ok: false, error: 'unavailable', message };
  }
  return { ok: false, error: 'unknown', message };
}

export function safeStorage(kind: StorageKind): Storage | null {
  try {
    return kind === 'local' ? localStorage : sessionStorage;
  } catch {
    return null;
  }
}

export function dedupeStrings(values: readonly string[]): string[] {
  return [
    ...new Set(
      values.filter((value) => typeof value === 'string' && value.length > 0),
    ),
  ];
}

export function parseStringArray(raw: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (Array.isArray(parsed)) {
      return dedupeStrings(
        parsed.filter((entry): entry is string => typeof entry === 'string'),
      );
    }
  } catch {
    /* Invalid stored array is safely treated as empty. */
  }
  return [];
}

export function readStringList(kind: StorageKind, key: string): string[] {
  try {
    return parseStringArray(safeStorage(kind)?.getItem(key) ?? null);
  } catch {
    return [];
  }
}

export function readLocalStringArray(key: string): string[] {
  return readStringList('local', key);
}

export function readSessionStringArray(key: string): string[] {
  return readStringList('session', key);
}

export function writeStringList(
  kind: StorageKind,
  key: string,
  values: readonly string[],
): StorageWriteResult {
  const storage = safeStorage(kind);
  if (!storage) {
    return {
      ok: false,
      error: 'unavailable',
      message: `${kind}Storage is unavailable`,
    };
  }
  try {
    storage.setItem(key, JSON.stringify(dedupeStrings(values)));
    return storageWriteOk;
  } catch (error) {
    return storageWriteFailure(error);
  }
}

export function writeLocalStringArray(
  key: string,
  values: readonly string[],
): StorageWriteResult {
  return writeStringList('local', key, values);
}

export function writeSessionStringArray(
  key: string,
  values: readonly string[],
): StorageWriteResult {
  return writeStringList('session', key, values);
}

/** Raw snapshot string for useSyncExternalStore (stable identity). */
export function stringListSnapshot(kind: StorageKind, key: string): string {
  try {
    return safeStorage(kind)?.getItem(key) ?? '[]';
  } catch {
    return '[]';
  }
}

export function dispatchStoreChange(eventName: string) {
  try {
    window.dispatchEvent(new Event(eventName));
  } catch {
    /* Non-browser or restricted environment: nothing to notify. */
  }
}

export function subscribeToStore(
  eventNames: readonly string[],
  callback: () => void,
): () => void {
  for (const eventName of eventNames) {
    window.addEventListener(eventName, callback);
  }
  window.addEventListener('storage', callback);
  return () => {
    for (const eventName of eventNames) {
      window.removeEventListener(eventName, callback);
    }
    window.removeEventListener('storage', callback);
  };
}

/**
 * Lossless legacy-id migration.
 *
 * `resolveLegacyPaintIds` maps legacy brand/range/code keys to
 * stable catalog ids and reports ambiguous/unknown entries instead
 * of guessing. Those entries are preserved verbatim here — paints
 * removed from the catalog, ambiguous legacy keys the person still
 * has to disambiguate, custom paints, ids from a newer backup — so
 * a migration can never lose a saved selection.
 */
export type PaintIdMigration = {
  ids: string[];
  /** How many ids changed form (legacy key -> stable id). */
  migratedCount: number;
  /** Legacy keys matching more than one catalog paint, kept as-is. */
  ambiguousIds: string[];
  /** Ids kept as-is because the catalog does not know them. */
  unresolvedIds: string[];
  changed: boolean;
};

export function migratePaintIds(
  ids: readonly string[],
  catalog: readonly CatalogPaint[],
): PaintIdMigration {
  const unique = dedupeStrings(ids);
  if (!catalog.length) {
    return {
      ids: unique,
      migratedCount: 0,
      ambiguousIds: [],
      unresolvedIds: unique,
      changed: false,
    };
  }
  const resolution = resolveLegacyPaintIds(unique, catalog);
  const unresolvedIds = dedupeStrings([
    ...resolution.ambiguousLegacyKeys,
    ...resolution.unknownIds.filter((id) => !id.startsWith('custom:')),
  ]);
  const next = dedupeStrings([
    ...resolution.ids,
    ...resolution.ambiguousLegacyKeys,
    ...resolution.unknownIds,
  ]);
  const migratedCount = unique.filter((id) => !next.includes(id)).length;
  return {
    ids: next,
    migratedCount,
    ambiguousIds: resolution.ambiguousLegacyKeys,
    unresolvedIds,
    changed:
      next.length !== unique.length ||
      next.some((id, index) => id !== unique[index]),
  };
}
