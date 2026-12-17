import { useMemo, useSyncExternalStore } from 'react';
import type { CatalogPaint } from '../domain/color/catalog';
import { parseStringArray } from './local-string-list';
import { requestStudioPersistence } from './storage-persist';

const key = 'minipaint:owned-paints:v1';
export const ownedPaintsStorageKey = key;
const eventName = 'owned-paints-change';

export function paintKey(paint: CatalogPaint) {
  return JSON.stringify([paint.brand, paint.range, paint.code || paint.name]);
}

function snapshot() {
  try {
    return localStorage.getItem(key) ?? '[]';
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

export function useOwnedPaints() {
  const raw = useSyncExternalStore(subscribe, snapshot);
  return useMemo(() => parse(raw), [raw]);
}

export function readOwnedPaintIds(): string[] {
  return [...parse(snapshot())];
}

export function mergeOwnedPaintIds(incoming: string[]) {
  localStorage.setItem(
    key,
    JSON.stringify([...new Set([...readOwnedPaintIds(), ...incoming])]),
  );
  window.dispatchEvent(new Event(eventName));
}

export function setOwnedPaint(paint: CatalogPaint, owned: boolean) {
  const ids = parse(snapshot());
  if (owned) ids.add(paintKey(paint));
  else ids.delete(paintKey(paint));
  localStorage.setItem(key, JSON.stringify([...ids]));
  window.dispatchEvent(new Event(eventName));
  if (owned) void requestStudioPersistence();
}
