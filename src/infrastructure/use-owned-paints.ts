import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { paintKey, type CatalogPaint } from '../domain/color/catalog';
import { isHexColor } from '../domain/color/hex-color';
import {
  customPaintsChangeEvent,
  customPaintsSessionKey,
  customPaintsStorageKey,
  dedupeStrings,
  dispatchStoreChange,
  migratePaintIds,
  ownedPaintsChangeEvent,
  ownedPaintsSessionKey,
  ownedPaintsStorageKey,
  paintSelectionModeChangeEvent,
  paintSelectionModeKey,
  parseStringArray,
  readStringList,
  safeStorage,
  storageWriteFailure,
  stringListSnapshot,
  subscribeToStore,
  writeStringList,
  type PaintIdMigration,
  type StorageWriteResult,
} from './local-string-list';
import { requestStudioPersistence } from './storage-persist';
import {
  migrateWishlistPaintIds,
  readWishlistPaintIds,
  setWishlistPaint,
  useWishlistPaints,
  writeWishlistPaintIds,
  type WishlistWriteResult,
} from './use-wishlist-paints';

export { paintKey, ownedPaintsStorageKey, ownedPaintsSessionKey };
export type { StorageWriteResult };

/**
 * "Tenho" selection has two layers:
 *
 * - session: quick picks kept in sessionStorage ("só agora"). This
 *   is the default for people who never asked for an inventory —
 *   nothing is persisted in the browser beyond the tab session.
 * - saved: picks the person explicitly chose to keep in this
 *   browser (localStorage, historical backup-compatible `string[]`).
 *
 * The effective owned set is the union of both. Marking "Tenho" is
 * exclusive with "Quero comprar"; unmarking removes the paint from
 * both layers. Every write returns a typed result and never throws.
 */

export type PaintSelectionMode = 'session' | 'saved';

export type OwnedWriteResult = StorageWriteResult & {
  /** Where the mark landed ('none' when unmarking or on failure). */
  persisted: PaintSelectionMode | 'none';
  /** True when marking owned removed the paint from "Quero comprar". */
  removedFromWishlist: boolean;
};

export type SetOwnedOptions = {
  /**
   * true: save in this browser (localStorage).
   * false: session only ("só agora").
   * Defaults to true for backward compatibility with existing
   * callers; the inventory passes the person's chosen mode.
   */
  persist?: boolean;
};

function subscribeOwned(callback: () => void) {
  return subscribeToStore([ownedPaintsChangeEvent], callback);
}

function savedSnapshot() {
  return stringListSnapshot('local', ownedPaintsStorageKey);
}

function sessionSnapshot() {
  return stringListSnapshot('session', ownedPaintsSessionKey);
}

function effectiveSnapshot() {
  return `${savedSnapshot()}\n${sessionSnapshot()}`;
}

export function readSavedOwnedPaintIds(): string[] {
  return readStringList('local', ownedPaintsStorageKey);
}

export function readSessionOwnedPaintIds(): string[] {
  return readStringList('session', ownedPaintsSessionKey);
}

/**
 * Effective owned ids (saved + session). Backup export uses this so
 * a session selection the person is actively using is not lost from
 * the file; the format stays `string[]`.
 */
export function readOwnedPaintIds(): string[] {
  return dedupeStrings([
    ...readSavedOwnedPaintIds(),
    ...readSessionOwnedPaintIds(),
  ]);
}

export function useSavedOwnedPaints(): ReadonlySet<string> {
  const raw = useSyncExternalStore(subscribeOwned, savedSnapshot);
  return useMemo(() => new Set(parseStringArray(raw)), [raw]);
}

export function useSessionOwnedPaints(): ReadonlySet<string> {
  const raw = useSyncExternalStore(subscribeOwned, sessionSnapshot);
  return useMemo(() => new Set(parseStringArray(raw)), [raw]);
}

/** Effective owned set (saved + session), as existing callers expect. */
export function useOwnedPaints(): ReadonlySet<string> {
  const raw = useSyncExternalStore(subscribeOwned, effectiveSnapshot);
  return useMemo(() => {
    const [saved, session] = raw.split('\n');
    return new Set([
      ...parseStringArray(saved ?? '[]'),
      ...parseStringArray(session ?? '[]'),
    ]);
  }, [raw]);
}

function writeSavedOwned(ids: readonly string[]): StorageWriteResult {
  const result = writeStringList('local', ownedPaintsStorageKey, ids);
  if (result.ok) dispatchStoreChange(ownedPaintsChangeEvent);
  return result;
}

function writeSessionOwned(ids: readonly string[]): StorageWriteResult {
  const result = writeStringList('session', ownedPaintsSessionKey, ids);
  if (result.ok) dispatchStoreChange(ownedPaintsChangeEvent);
  return result;
}

/**
 * Backup import merge into the saved layer. Keeps the plain
 * `string[]` format; exclusivity against the wishlist is reconciled
 * by `migrateAllPaintSelections` (owned wins) once the catalog is
 * available, so importing never silently drops an entry.
 */
export function mergeOwnedPaintIds(
  incoming: readonly string[],
): StorageWriteResult {
  return writeSavedOwned(
    dedupeStrings([...readSavedOwnedPaintIds(), ...incoming]),
  );
}

export function setOwnedPaintId(
  id: string,
  owned: boolean,
  options: SetOwnedOptions = {},
): OwnedWriteResult {
  const persist = options.persist ?? true;
  const saved = readSavedOwnedPaintIds();
  const session = readSessionOwnedPaintIds();

  if (!owned) {
    const results: StorageWriteResult[] = [];
    if (saved.includes(id)) {
      results.push(writeSavedOwned(saved.filter((item) => item !== id)));
    }
    if (session.includes(id)) {
      results.push(writeSessionOwned(session.filter((item) => item !== id)));
    }
    const failed = results.find((result) => !result.ok);
    return failed
      ? { ...failed, persisted: 'none', removedFromWishlist: false }
      : { ok: true, persisted: 'none', removedFromWishlist: false };
  }

  const wishlist = readWishlistPaintIds();
  const removedFromWishlist = wishlist.includes(id);
  // Exclusivity first: if the wishlist cleanup cannot be written,
  // nothing changes and the caller can explain the failure.
  if (removedFromWishlist) {
    const cleanup = writeWishlistPaintIds(
      wishlist.filter((item) => item !== id),
    );
    if (!cleanup.ok) {
      return { ...cleanup, persisted: 'none', removedFromWishlist: false };
    }
  }

  if (!persist && saved.includes(id)) {
    return { ok: true, persisted: 'saved', removedFromWishlist };
  }
  const result = persist
    ? writeSavedOwned([...saved, id])
    : writeSessionOwned([...session, id]);
  if (!result.ok) {
    if (removedFromWishlist) writeWishlistPaintIds(wishlist);
    return { ...result, persisted: 'none', removedFromWishlist: false };
  }
  // Promoting to saved clears the session copy; a session mark never
  // downgrades an already-saved paint.
  if (persist && session.includes(id)) {
    writeSessionOwned(session.filter((item) => item !== id));
  }
  if (persist) void requestStudioPersistence();
  return {
    ok: true,
    persisted: persist ? 'saved' : 'session',
    removedFromWishlist,
  };
}

export function setOwnedPaint(
  paint: CatalogPaint,
  owned: boolean,
  options: SetOwnedOptions = {},
): OwnedWriteResult {
  return setOwnedPaintId(paintKey(paint), owned, options);
}

export function toggleOwnedPaint(
  paint: CatalogPaint,
  options: SetOwnedOptions = {},
): OwnedWriteResult & { owned: boolean } {
  const owned = !readOwnedPaintIds().includes(paintKey(paint));
  return { ...setOwnedPaint(paint, owned, options), owned };
}

/** Move the whole session selection into this browser's saved list. */
export function saveSessionSelection(): StorageWriteResult & {
  movedCount: number;
} {
  const session = readSessionOwnedPaintIds();
  const sessionCustom = readCustomPaints('session');
  if (!session.length && !sessionCustom.length) {
    return { ok: true, movedCount: 0 };
  }
  const savedResult = writeSavedOwned([
    ...readSavedOwnedPaintIds(),
    ...session,
  ]);
  if (!savedResult.ok) return { ...savedResult, movedCount: 0 };
  if (sessionCustom.length) {
    const customResult = writeCustomPaints('saved', [
      ...readCustomPaints('saved'),
      ...sessionCustom,
    ]);
    if (!customResult.ok) return { ...customResult, movedCount: 0 };
    writeCustomPaints('session', []);
  }
  writeSessionOwned([]);
  void requestStudioPersistence();
  return { ok: true, movedCount: session.length };
}

/* ------------------------------------------------------------------ */
/* Selection mode: "só agora" vs "salvar neste navegador"              */
/* ------------------------------------------------------------------ */

function modeSnapshot(): string {
  try {
    return safeStorage('session')?.getItem(paintSelectionModeKey) ?? '';
  } catch {
    return '';
  }
}

function subscribeMode(callback: () => void) {
  return subscribeToStore(
    [paintSelectionModeChangeEvent, ownedPaintsChangeEvent],
    callback,
  );
}

/**
 * The mode the person chose for new marks. Until they choose, people
 * with an existing saved selection keep saving (previous behavior)
 * and everyone else starts session-only, so using the tool never
 * creates a permanent inventory by surprise.
 */
export function readPaintSelectionMode(): PaintSelectionMode {
  const explicit = modeSnapshot();
  if (explicit === 'session' || explicit === 'saved') return explicit;
  return readSavedOwnedPaintIds().length || readCustomPaints('saved').length
    ? 'saved'
    : 'session';
}

export function setPaintSelectionMode(
  mode: PaintSelectionMode,
): StorageWriteResult {
  const storage = safeStorage('session');
  if (!storage) {
    return {
      ok: false,
      error: 'unavailable',
      message: 'sessionStorage is unavailable',
    };
  }
  try {
    storage.setItem(paintSelectionModeKey, mode);
  } catch (error) {
    return storageWriteFailure(error);
  }
  dispatchStoreChange(paintSelectionModeChangeEvent);
  return { ok: true };
}

export function usePaintSelectionMode(): {
  mode: PaintSelectionMode;
  setMode: (mode: PaintSelectionMode) => StorageWriteResult;
} {
  const raw = useSyncExternalStore(
    subscribeMode,
    () => `${modeSnapshot()}:${readSavedOwnedPaintIds().length}`,
  );
  const mode = useMemo<PaintSelectionMode>(() => {
    void raw;
    return readPaintSelectionMode();
  }, [raw]);
  const setMode = useCallback(
    (next: PaintSelectionMode) => setPaintSelectionMode(next),
    [],
  );
  return { mode, setMode };
}

/* ------------------------------------------------------------------ */
/* Custom paints (outside the catalog)                                 */
/* ------------------------------------------------------------------ */

export type CustomPaintKind =
  | 'standard'
  | 'metallic'
  | 'wash'
  | 'contrast'
  | 'primer'
  | 'air'
  | 'technical'
  | 'spray'
  | 'gloss'
  | 'unknown';

export const customPaintKinds: readonly CustomPaintKind[] = [
  'standard',
  'metallic',
  'wash',
  'contrast',
  'primer',
  'air',
  'technical',
  'spray',
  'gloss',
  'unknown',
];

export type CustomPaint = {
  id: string;
  name: string;
  hex: string;
  kind: CustomPaintKind;
  /** Optional tinting strength, 0.1–5 (1 = typical). */
  strength?: number;
};

export type CustomPaintInput = {
  name: string;
  hex: string;
  kind?: CustomPaintKind;
  strength?: number;
};

const customKindRange: Record<CustomPaintKind, string> = {
  standard: '',
  metallic: 'Metallic',
  wash: 'Wash',
  contrast: 'Contrast',
  primer: 'Primer',
  air: 'Air',
  technical: 'Technical',
  spray: 'Spray',
  gloss: 'Gloss',
  unknown: '',
};

export type CustomCatalogPaint = CatalogPaint & {
  tintingStrength?: number;
  custom: true;
  customKind: CustomPaintKind;
};

export function customPaintToCatalogPaint(
  paint: CustomPaint,
): CustomCatalogPaint {
  return {
    id: paint.id,
    brand: '',
    name: paint.name,
    code: '',
    range: customKindRange[paint.kind],
    hex: paint.hex,
    custom: true,
    customKind: paint.kind,
    ...(paint.strength !== undefined
      ? { tintingStrength: paint.strength }
      : {}),
  };
}

export function isCustomPaintId(id: string): boolean {
  return id.startsWith('custom:');
}

function parseCustomPaints(raw: string | null): CustomPaint[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const paints: CustomPaint[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const candidate = entry as Partial<CustomPaint>;
      if (
        typeof candidate.id !== 'string' ||
        !isCustomPaintId(candidate.id) ||
        typeof candidate.name !== 'string' ||
        !candidate.name.trim() ||
        !isHexColor(candidate.hex)
      ) {
        continue;
      }
      paints.push({
        id: candidate.id,
        name: candidate.name.slice(0, 80),
        hex: candidate.hex.toLowerCase(),
        kind: customPaintKinds.includes(candidate.kind as CustomPaintKind)
          ? (candidate.kind as CustomPaintKind)
          : 'unknown',
        ...(typeof candidate.strength === 'number' &&
        Number.isFinite(candidate.strength) &&
        candidate.strength >= 0.1 &&
        candidate.strength <= 5
          ? { strength: candidate.strength }
          : {}),
      });
    }
    return paints;
  } catch {
    return [];
  }
}

export function readCustomPaints(layer: PaintSelectionMode): CustomPaint[] {
  try {
    const raw =
      layer === 'saved'
        ? safeStorage('local')?.getItem(customPaintsStorageKey)
        : safeStorage('session')?.getItem(customPaintsSessionKey);
    return parseCustomPaints(raw ?? null);
  } catch {
    return [];
  }
}

/** Effective custom paints; the saved copy wins over the session one. */
export function readEffectiveCustomPaints(): CustomPaint[] {
  const byId = new Map<string, CustomPaint>();
  for (const paint of readCustomPaints('session')) byId.set(paint.id, paint);
  for (const paint of readCustomPaints('saved')) byId.set(paint.id, paint);
  return [...byId.values()];
}

function writeCustomPaints(
  layer: PaintSelectionMode,
  paints: readonly CustomPaint[],
): StorageWriteResult {
  const storage = safeStorage(layer === 'saved' ? 'local' : 'session');
  if (!storage) {
    return {
      ok: false,
      error: 'unavailable',
      message: 'Storage is unavailable',
    };
  }
  try {
    storage.setItem(
      layer === 'saved' ? customPaintsStorageKey : customPaintsSessionKey,
      JSON.stringify(paints),
    );
  } catch (error) {
    return storageWriteFailure(error);
  }
  dispatchStoreChange(customPaintsChangeEvent);
  return { ok: true };
}

function subscribeCustom(callback: () => void) {
  return subscribeToStore([customPaintsChangeEvent], callback);
}

function customSnapshot() {
  return `${stringListSnapshot('local', customPaintsStorageKey)}\n${stringListSnapshot('session', customPaintsSessionKey)}`;
}

export function useCustomPaints(): {
  paints: CustomPaint[];
  savedPaints: CustomPaint[];
  sessionPaints: CustomPaint[];
} {
  const raw = useSyncExternalStore(subscribeCustom, customSnapshot);
  return useMemo(() => {
    void raw;
    return {
      paints: readEffectiveCustomPaints(),
      savedPaints: readCustomPaints('saved'),
      sessionPaints: readCustomPaints('session'),
    };
  }, [raw]);
}

export type AddCustomPaintResult = StorageWriteResult & {
  paint?: CustomPaint;
  persisted: PaintSelectionMode | 'none';
  errorField?: 'name' | 'hex' | 'strength';
};

/**
 * Add a paint that is not in the catalog. It joins the owned
 * selection in the chosen layer: session by default, and only
 * written to this browser when the person chooses to save.
 */
export function addCustomPaint(
  input: CustomPaintInput,
  options: SetOwnedOptions = {},
): AddCustomPaintResult {
  const name = input.name.trim().slice(0, 80);
  if (!name) {
    return {
      ok: false,
      error: 'unknown',
      message: 'Custom paint needs a name',
      persisted: 'none',
      errorField: 'name',
    };
  }
  const hex = input.hex.trim().toLowerCase();
  if (!isHexColor(hex)) {
    return {
      ok: false,
      error: 'unknown',
      message: 'Custom paint needs a valid HEX color',
      persisted: 'none',
      errorField: 'hex',
    };
  }
  if (
    input.strength !== undefined &&
    (!Number.isFinite(input.strength) ||
      input.strength < 0.1 ||
      input.strength > 5)
  ) {
    return {
      ok: false,
      error: 'unknown',
      message: 'Tinting strength must be between 0.1 and 5',
      persisted: 'none',
      errorField: 'strength',
    };
  }
  const persist = options.persist ?? false;
  const layer: PaintSelectionMode = persist ? 'saved' : 'session';
  const paint: CustomPaint = {
    id: `custom:${
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    }`,
    name,
    hex,
    kind: input.kind ?? 'standard',
    ...(input.strength !== undefined ? { strength: input.strength } : {}),
  };
  const writeResult = writeCustomPaints(layer, [
    ...readCustomPaints(layer),
    paint,
  ]);
  if (!writeResult.ok) {
    return { ...writeResult, persisted: 'none' };
  }
  const ownedResult = setOwnedPaintId(paint.id, true, { persist });
  if (!ownedResult.ok) {
    writeCustomPaints(
      layer,
      readCustomPaints(layer).filter((item) => item.id !== paint.id),
    );
    return { ...ownedResult, persisted: 'none' };
  }
  return { ok: true, paint, persisted: layer };
}

export function removeCustomPaint(id: string): StorageWriteResult {
  const results: StorageWriteResult[] = [];
  for (const layer of ['saved', 'session'] as const) {
    const paints = readCustomPaints(layer);
    if (paints.some((paint) => paint.id === id)) {
      results.push(
        writeCustomPaints(
          layer,
          paints.filter((paint) => paint.id !== id),
        ),
      );
    }
  }
  const ownedResult = setOwnedPaintId(id, false);
  if (!ownedResult.ok) results.push(ownedResult);
  const failed = results.find((result) => !result.ok);
  return failed ?? { ok: true };
}

/** Persist one session custom paint (and its owned mark) locally. */
export function saveCustomPaint(id: string): StorageWriteResult {
  const paint = readCustomPaints('session').find((item) => item.id === id);
  if (!paint) return { ok: true };
  const result = writeCustomPaints('saved', [
    ...readCustomPaints('saved').filter((item) => item.id !== id),
    paint,
  ]);
  if (!result.ok) return result;
  writeCustomPaints(
    'session',
    readCustomPaints('session').filter((item) => item.id !== id),
  );
  return setOwnedPaintId(id, true, { persist: true });
}

/* ------------------------------------------------------------------ */
/* Migration + resolution helpers for ColorTools / inventory           */
/* ------------------------------------------------------------------ */

export function migrateOwnedPaintIds(catalog: readonly CatalogPaint[]): {
  result: StorageWriteResult;
  saved: PaintIdMigration;
  session: PaintIdMigration;
} {
  const saved = migratePaintIds(readSavedOwnedPaintIds(), catalog);
  const session = migratePaintIds(readSessionOwnedPaintIds(), catalog);
  let result: StorageWriteResult = { ok: true };
  if (saved.changed) result = writeSavedOwned(saved.ids);
  if (result.ok && session.changed) result = writeSessionOwned(session.ids);
  return { result, saved, session };
}

/**
 * Full reconciliation once the catalog is available: migrate legacy
 * keys in both lists without losing unknown/ambiguous ids, then
 * enforce Tenho/Quero exclusivity with owned winning (a paint the
 * person physically has should not stay on the shopping list).
 */
export function migrateAllPaintSelections(
  catalog: readonly CatalogPaint[],
): StorageWriteResult & { unresolvedIds: string[]; ambiguousIds: string[] } {
  if (!catalog.length) {
    return { ok: true, unresolvedIds: [], ambiguousIds: [] };
  }
  const owned = migrateOwnedPaintIds(catalog);
  if (!owned.result.ok) {
    return { ...owned.result, unresolvedIds: [], ambiguousIds: [] };
  }
  const wishlist = migrateWishlistPaintIds(catalog);
  if (!wishlist.ok) {
    return { ...wishlist, unresolvedIds: [], ambiguousIds: [] };
  }
  const ownedIds = new Set(readOwnedPaintIds());
  const wishlistIds = readWishlistPaintIds();
  const overlapping = wishlistIds.filter((id) => ownedIds.has(id));
  if (overlapping.length) {
    const cleanup = writeWishlistPaintIds(
      wishlistIds.filter((id) => !ownedIds.has(id)),
    );
    if (!cleanup.ok) {
      return { ...cleanup, unresolvedIds: [], ambiguousIds: [] };
    }
  }
  return {
    ok: true,
    unresolvedIds: dedupeStrings([
      ...owned.saved.unresolvedIds,
      ...owned.session.unresolvedIds,
      ...wishlist.migration.unresolvedIds,
    ]),
    ambiguousIds: dedupeStrings([
      ...owned.saved.ambiguousIds,
      ...owned.session.ambiguousIds,
      ...wishlist.migration.ambiguousIds,
    ]),
  };
}

/**
 * Resolve the effective owned selection to paint objects for the
 * solver/results: catalog paints by stable id plus custom paints.
 * Unknown ids are skipped here but stay stored (lossless).
 */
export function resolveOwnedPaints(
  catalog: readonly CatalogPaint[],
  ownedIds: ReadonlySet<string>,
  customPaints: readonly CustomPaint[] = [],
): CatalogPaint[] {
  const resolved: CatalogPaint[] = [];
  const seen = new Set<string>();
  for (const paint of catalog) {
    const id = paintKey(paint);
    if (ownedIds.has(id) && !seen.has(id)) {
      seen.add(id);
      resolved.push(paint);
    }
  }
  for (const paint of customPaints) {
    if (ownedIds.has(paint.id) && !seen.has(paint.id)) {
      seen.add(paint.id);
      resolved.push(customPaintToCatalogPaint(paint));
    }
  }
  return resolved;
}

export function resolveWishlistPaints(
  catalog: readonly CatalogPaint[],
  wishlistIds: ReadonlySet<string>,
): CatalogPaint[] {
  const seen = new Set<string>();
  return catalog.filter((paint) => {
    const id = paintKey(paint);
    if (!wishlistIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/**
 * One hook for ColorTools/inventory: effective selection, layers,
 * mode and typed write actions with exclusivity built in.
 */
export function usePaintSelection() {
  const ownedIds = useOwnedPaints();
  const savedOwnedIds = useSavedOwnedPaints();
  const sessionOwnedIds = useSessionOwnedPaints();
  const wishlistIds = useWishlistPaints();
  const custom = useCustomPaints();
  const { mode, setMode } = usePaintSelectionMode();

  const setOwned = useCallback(
    (paint: CatalogPaint, owned: boolean, persist?: boolean) =>
      setOwnedPaint(paint, owned, {
        persist: persist ?? mode === 'saved',
      }),
    [mode],
  );
  const setWanted = useCallback(
    (paint: CatalogPaint, wanted: boolean): WishlistWriteResult =>
      setWishlistPaint(paint, wanted),
    [],
  );

  return {
    ownedIds,
    savedOwnedIds,
    sessionOwnedIds,
    wishlistIds,
    customPaints: custom.paints,
    savedCustomPaints: custom.savedPaints,
    sessionCustomPaints: custom.sessionPaints,
    mode,
    setMode,
    setOwned,
    setWanted,
    addCustomPaint: useCallback(
      (input: CustomPaintInput, persist?: boolean) =>
        addCustomPaint(input, { persist: persist ?? mode === 'saved' }),
      [mode],
    ),
    removeCustomPaint: useCallback((id: string) => removeCustomPaint(id), []),
    saveCustomPaint: useCallback((id: string) => saveCustomPaint(id), []),
    saveSessionSelection: useCallback(() => saveSessionSelection(), []),
  };
}


/** Validate custom paint definitions carried by an Atelier backup. */
export function readBackupCustomPaints(value: unknown): {
  paints: CustomPaint[];
  invalidCount: number;
} | null {
  if (!Array.isArray(value)) return null;
  const paints = parseCustomPaints(JSON.stringify(value));
  return { paints, invalidCount: value.length - paints.length };
}

/** Merge imported custom paint definitions into the saved layer. */
export function mergeCustomPaints(
  incoming: readonly CustomPaint[],
): StorageWriteResult {
  const byId = new Map(readCustomPaints('saved').map((paint) => [paint.id, paint]));
  for (const paint of incoming) byId.set(paint.id, paint);
  return writeCustomPaints('saved', [...byId.values()]);
}

export { customPaintsStorageKey };


/** Replace one stored selection id everywhere it appears (legacy disambiguation). */
export function replacePaintSelectionId(
  oldId: string,
  newId: string,
): StorageWriteResult {
  const replace = (ids: string[]) =>
    [...new Set(ids.map((id) => (id === oldId ? newId : id)))];
  const saved = readSavedOwnedPaintIds();
  const session = readSessionOwnedPaintIds();
  const wishlist = readWishlistPaintIds();
  if (saved.includes(oldId)) {
    const result = writeSavedOwned(replace(saved));
    if (!result.ok) return result;
  }
  if (session.includes(oldId)) {
    const result = writeSessionOwned(replace(session));
    if (!result.ok) return result;
  }
  if (wishlist.includes(oldId)) {
    const result = writeWishlistPaintIds(replace(wishlist));
    if (!result.ok) return result;
  }
  return { ok: true };
}
