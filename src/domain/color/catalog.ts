import { isHexColor } from './hex-color';
import { searchTerms, searchText } from '../search-text';

/**
 * How much trust the digital swatch deserves. The shipped catalog is a
 * community snapshot (see docs/paint-catalog.md): every HEX is a
 * community-reported digital approximation, never a measured pigment
 * value, so parsed paints are 'community'. 'unknown' is for paints
 * built by hand or from data without provenance.
 */
export type HexConfidence = 'community' | 'unknown';

export type CatalogPaint = {
  brand: string;
  name: string;
  code: string;
  range: string;
  hex: string;
  /**
   * Stable deterministic identity (see paintId). Assigned by
   * parseCatalog; absent on hand-built objects, where paintId derives
   * the same value from the descriptive fields.
   */
  id?: string;
  /** Provenance of the catalog snapshot this paint came from. */
  source?: string;
  sourceBlob?: string;
  hexConfidence?: HexConfidence;
  /** Only set when the catalog data itself says so (e.g. a
   * "(discontinued)" range). Absence means "no evidence", not "current". */
  discontinued?: boolean;
};

type PaintIdentityFields = Pick<
  CatalogPaint,
  'brand' | 'range' | 'code' | 'name'
> &
  Partial<Pick<CatalogPaint, 'hex' | 'id'>>;

/**
 * The pre-2026 identity: brand + range + (code or name). It collides
 * for 6 keys in the real catalog (same code reused for different
 * paints), which is why it is only kept to migrate saved inventory
 * and wishlist entries via resolveLegacyPaintIds.
 */
export function legacyPaintKey(
  paint: Pick<CatalogPaint, 'brand' | 'range' | 'code' | 'name'>,
): string {
  return JSON.stringify([paint.brand, paint.range, paint.code || paint.name]);
}

/**
 * Stable deterministic paint identity. Includes brand, range, code,
 * name and hex so reused codes and same-name variants never collide;
 * verified unique across the real 4,741-paint catalog. When a parsed
 * catalog contains exact duplicate rows, parseCatalog appends a
 * deterministic "#2", "#3", ... occurrence suffix so ids stay unique
 * within that catalog. The "paint:" prefix distinguishes new ids
 * from legacy keys during migration.
 */
export function paintId(paint: PaintIdentityFields): string {
  if (paint.id) return paint.id;
  return (
    'paint:' +
    JSON.stringify([
      paint.brand,
      paint.range,
      paint.code,
      paint.name,
      (paint.hex ?? '').toLowerCase(),
    ])
  );
}

/**
 * Canonical key for inventory, wishlist and React lists. Returns the
 * stable id when the paint carries one and the same deterministic id
 * derived from its fields otherwise, so hand-built objects never
 * collide the way the legacy key did.
 */
export function paintKey(paint: PaintIdentityFields): string {
  return paintId(paint);
}

export type LegacyPaintIdResolution = {
  /** New stable ids, deduplicated, in input order. */
  ids: string[];
  /**
   * Legacy keys that match more than one catalog paint. They are NOT
   * expanded or guessed: the caller must ask the user which paint
   * they own instead of silently marking the wrong one.
   */
  ambiguousLegacyKeys: string[];
  /** Entries matching no catalog paint by new id or legacy key. */
  unknownIds: string[];
};

/**
 * Migrates saved inventory/wishlist entries to stable ids. Entries
 * that already are stable ids are preserved, legacy keys with a
 * single catalog match migrate to that paint's id, ambiguous legacy
 * keys and unknown entries are reported instead of guessed.
 */
export function resolveLegacyPaintIds(
  savedIds: readonly string[],
  paints: readonly CatalogPaint[],
): LegacyPaintIdResolution {
  const knownIds = new Set(paints.map((paint) => paintId(paint)));
  const byLegacyKey = new Map<string, CatalogPaint[]>();
  for (const paint of paints) {
    const key = legacyPaintKey(paint);
    const group = byLegacyKey.get(key);
    if (group) group.push(paint);
    else byLegacyKey.set(key, [paint]);
  }
  const ids: string[] = [];
  const seen = new Set<string>();
  const ambiguousLegacyKeys: string[] = [];
  const unknownIds: string[] = [];
  for (const saved of savedIds) {
    if (knownIds.has(saved)) {
      if (!seen.has(saved)) {
        seen.add(saved);
        ids.push(saved);
      }
      continue;
    }
    const matches = byLegacyKey.get(saved);
    if (!matches) {
      if (!unknownIds.includes(saved)) unknownIds.push(saved);
    } else if (matches.length > 1) {
      if (!ambiguousLegacyKeys.includes(saved)) {
        ambiguousLegacyKeys.push(saved);
      }
    } else {
      const id = paintId(matches[0]!);
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
  }
  return { ids, ambiguousLegacyKeys, unknownIds };
}

export function formatPaintMeta(paint: {
  brand?: string;
  code?: string;
  range?: string;
}): string {
  return [paint.brand, paint.code, paint.range].filter(Boolean).join(' · ');
}

export type RejectedCatalogRow = {
  /** Row index inside the brand file. */
  index: number;
  row: unknown;
  reason: string;
};

export type CatalogParseReport = {
  paints: CatalogPaint[];
  /** Invalid rows quarantined instead of failing the whole catalog. */
  rejected: RejectedCatalogRow[];
};

const discontinuedPattern = /\(discontinued\)/i;

/**
 * Parses one brand catalog file ({brand, source, sourceBlob, rows}).
 * A malformed top-level shape still throws (that is a broken file,
 * not a broken paint), but individual invalid rows are quarantined
 * in `rejected` so one bad row never empties the catalog or makes a
 * saved inventory look lost. Provenance (source/sourceBlob) is
 * preserved on every paint.
 */
export function parseCatalogWithReport(data: unknown): CatalogParseReport {
  if (!data || typeof data !== 'object') throw new Error('Invalid catalog');
  const { brand, rows, source, sourceBlob } = data as {
    brand: unknown;
    rows: unknown;
    source?: unknown;
    sourceBlob?: unknown;
  };
  if (typeof brand !== 'string' || !brand.trim() || !Array.isArray(rows)) {
    throw new Error('Invalid catalog');
  }
  const paints: CatalogPaint[] = [];
  const rejected: RejectedCatalogRow[] = [];
  const idOccurrences = new Map<string, number>();
  rows.forEach((row: unknown, index: number) => {
    if (!Array.isArray(row) || row.length !== 4) {
      rejected.push({
        index,
        row,
        reason: 'row is not [name, code, range, hex]',
      });
      return;
    }
    const [name, code, range, hex] = row as unknown[];
    if (
      typeof name !== 'string' ||
      !name.trim() ||
      typeof code !== 'string' ||
      typeof range !== 'string' ||
      !isHexColor(hex)
    ) {
      rejected.push({ index, row, reason: 'invalid name, code, range or hex' });
      return;
    }
    const paint: CatalogPaint = {
      brand,
      name,
      code: code === 'null' ? '' : code,
      range,
      hex: hex.toLowerCase(),
      hexConfidence:
        typeof source === 'string' && source ? 'community' : 'unknown',
      ...(typeof source === 'string' && source ? { source } : {}),
      ...(typeof sourceBlob === 'string' && sourceBlob ? { sourceBlob } : {}),
      ...(discontinuedPattern.test(range) ? { discontinued: true } : {}),
    };
    const baseId = paintId(paint);
    const occurrence = (idOccurrences.get(baseId) ?? 0) + 1;
    idOccurrences.set(baseId, occurrence);
    paint.id = occurrence === 1 ? baseId : `${baseId}#${occurrence}`;
    paints.push(paint);
  });
  return { paints, rejected };
}

/** Convenience wrapper when the quarantine report is not needed. */
export function parseCatalog(data: unknown): CatalogPaint[] {
  return parseCatalogWithReport(data).paints;
}

const keywordCache = new WeakMap<
  CatalogPaint,
  { text: string; normalized: string; name: string; code: string }
>();

function matchRank(
  entry: { normalized: string; name: string; code: string },
  fullQuery: string,
  terms: string[],
): number {
  if (entry.code === fullQuery || entry.name === fullQuery) return 0;
  if (
    entry.name.startsWith(fullQuery) ||
    (entry.code && entry.code.startsWith(fullQuery))
  ) {
    return 1;
  }
  const words = entry.name.split(/\s+/);
  if (
    terms.every(
      (term) => words.some((word) => word === term) || entry.code === term,
    )
  ) {
    return 2;
  }
  if (
    terms.every(
      (term) =>
        words.some((word) => word.startsWith(term)) ||
        entry.code.startsWith(term),
    )
  ) {
    return 3;
  }
  if (
    terms.every(
      (term) => entry.name.includes(term) || entry.code.includes(term),
    )
  ) {
    return 4;
  }
  return 5;
}

export function searchCatalog(
  paints: CatalogPaint[],
  query: string,
  limit = 30,
) {
  const terms = searchTerms(query);
  if (!terms.length) return paints.slice(0, limit);
  const fullQuery = searchText(query);
  const ranked: Array<{ paint: CatalogPaint; score: number; index: number }> =
    [];
  for (let index = 0; index < paints.length; index += 1) {
    const paint = paints[index]!;
    const text = [paint.brand, paint.name, paint.code, paint.range].join(' ');
    let cached = keywordCache.get(paint);
    if (cached?.text !== text) {
      cached = {
        text,
        normalized: searchText(text),
        name: searchText(paint.name),
        code: searchText(paint.code),
      };
      keywordCache.set(paint, cached);
    }
    if (!terms.every((term) => cached.normalized.includes(term))) continue;
    ranked.push({
      paint,
      score: matchRank(cached, fullQuery, terms),
      index,
    });
  }
  ranked.sort((a, b) => a.score - b.score || a.index - b.index);
  return ranked.slice(0, limit).map((item) => item.paint);
}
