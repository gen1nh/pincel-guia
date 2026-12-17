import { useMemo, useSyncExternalStore } from 'react';
import { formatPaintMeta, type CatalogPaint } from '../domain/color/catalog';
import { parseStringArray } from './local-string-list';
import { paintKey } from './use-owned-paints';

export const wishlistPaintsStorageKey = 'minipaint:wishlist-paints:v1';
const eventName = 'wishlist-paints-change';

function snapshot() {
  try {
    return localStorage.getItem(wishlistPaintsStorageKey) ?? '[]';
  } catch {
    return '[]';
  }
}

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback);
  window.addEventListener(eventName, callback);
  return () => {
    window.removeEventListener('storage', callback);
    window.removeEventListener(eventName, callback);
  };
}

function parse(raw: string): Set<string> {
  return new Set(parseStringArray(raw));
}

export function useWishlistPaints() {
  const raw = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => parse(raw), [raw]);
}

export function readWishlistPaintIds(): string[] {
  return [...parse(snapshot())];
}

export function mergeWishlistPaintIds(incoming: string[]) {
  localStorage.setItem(
    wishlistPaintsStorageKey,
    JSON.stringify([...new Set([...readWishlistPaintIds(), ...incoming])]),
  );
  window.dispatchEvent(new Event(eventName));
}

export function setWishlistPaint(paint: CatalogPaint, wanted: boolean) {
  const ids = parse(snapshot());
  if (wanted) ids.add(paintKey(paint));
  else ids.delete(paintKey(paint));
  localStorage.setItem(wishlistPaintsStorageKey, JSON.stringify([...ids]));
  window.dispatchEvent(new Event(eventName));
}

export function formatWishlistExportText(items: readonly CatalogPaint[]): string {
  return items
    .map((paint) => {
      const meta = formatPaintMeta(paint);
      return `- ${paint.name}${meta ? ` (${meta})` : ''} · ${paint.hex.toUpperCase()}`;
    })
    .join('\n');
}
