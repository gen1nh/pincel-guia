import { isHexColor } from './hex-color';
import { searchTerms, searchText } from '../search-text';

export type CatalogPaint = {
  brand: string;
  name: string;
  code: string;
  range: string;
  hex: string;
};

export function paintKey(
  paint: Pick<CatalogPaint, 'brand' | 'range' | 'code' | 'name'>,
): string {
  return JSON.stringify([paint.brand, paint.range, paint.code || paint.name]);
}

export function formatPaintMeta(paint: {
  brand?: string;
  code?: string;
  range?: string;
}): string {
  return [paint.brand, paint.code, paint.range].filter(Boolean).join(' · ');
}
export function parseCatalog(data: unknown): CatalogPaint[] {
  if (!data || typeof data !== 'object') throw new Error('Invalid catalog');
  const { brand, rows } = data as { brand: unknown; rows: unknown };
  if (typeof brand !== 'string' || !Array.isArray(rows))
    throw new Error('Invalid catalog');
  return rows.map((row: unknown): CatalogPaint => {
    if (!Array.isArray(row) || row.length !== 4)
      throw new Error('Invalid paint');
    const [name, code, range, hex] = row as unknown[];
    if (
      typeof name !== 'string' ||
      typeof code !== 'string' ||
      typeof range !== 'string' ||
      !isHexColor(hex)
    )
      throw new Error('Invalid paint');
    return { brand, name, code: code === 'null' ? '' : code, range, hex };
  });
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
  if (entry.name.startsWith(fullQuery) || (entry.code && entry.code.startsWith(fullQuery))) {
    return 1;
  }
  const words = entry.name.split(/\s+/);
  if (terms.every((term) => words.some((word) => word === term) || entry.code === term)) {
    return 2;
  }
  if (terms.every((term) => words.some((word) => word.startsWith(term)) || entry.code.startsWith(term))) {
    return 3;
  }
  if (terms.every((term) => entry.name.includes(term) || entry.code.includes(term))) {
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
  const ranked: Array<{ paint: CatalogPaint; score: number; index: number }> = [];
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
