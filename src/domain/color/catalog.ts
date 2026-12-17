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
  { text: string; normalized: string }
>();

export function searchCatalog(
  paints: CatalogPaint[],
  query: string,
  limit = 30,
) {
  const terms = searchTerms(query);
  const matches: CatalogPaint[] = [];
  for (const paint of paints) {
    const text = [paint.brand, paint.name, paint.code, paint.range].join(' ');
    let cached = keywordCache.get(paint);
    if (cached?.text !== text) {
      cached = { text, normalized: searchText(text) };
      keywordCache.set(paint, cached);
    }
    if (!terms.every((term) => cached.normalized.includes(term))) continue;
    matches.push(paint);
    if (matches.length >= limit) break;
  }
  return matches;
}
