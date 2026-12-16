import type { CatalogPaint } from '../domain/color/catalog';
import { isHexColor } from '../domain/color/hex-color';

export const celDraftStorageKey = 'minipaint:cel-draft:v1';

export type CelDraftRegionSetting = {
  paint?: CatalogPaint;
  contrast: number;
  temperature: number;
};

export type CelDraftState = {
  region?: string;
  modelId?: string;
  settings: Partial<Record<string, CelDraftRegionSetting>>;
};

export function readCelDraft(): CelDraftState | undefined {
  try {
    const raw = localStorage.getItem(celDraftStorageKey);
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as Partial<CelDraftState>;
    if (!parsed || typeof parsed.settings !== 'object' || !parsed.settings) {
      return undefined;
    }
    const clean: Partial<Record<string, CelDraftRegionSetting>> = {};
    for (const [regionKey, entry] of Object.entries(parsed.settings)) {
      if (!entry || typeof entry !== 'object') continue;
      if (
        typeof entry.contrast !== 'number' ||
        !Number.isFinite(entry.contrast) ||
        typeof entry.temperature !== 'number' ||
        !Number.isFinite(entry.temperature)
      ) {
        continue;
      }
      if (
        entry.paint &&
        (!isHexColor(entry.paint.hex) || typeof entry.paint.name !== 'string')
      ) {
        continue;
      }
      clean[regionKey] = {
        ...(entry.paint ? { paint: entry.paint } : {}),
        contrast: entry.contrast,
        temperature: entry.temperature,
      };
    }
    return {
      ...(typeof parsed.region === 'string' ? { region: parsed.region } : {}),
      ...(typeof parsed.modelId === 'string' ? { modelId: parsed.modelId } : {}),
      settings: clean,
    };
  } catch {
    return undefined;
  }
}

export function writeCelDraft(next: CelDraftState | undefined) {
  try {
    if (!next || Object.keys(next.settings).length === 0) {
      localStorage.removeItem(celDraftStorageKey);
    } else {
      localStorage.setItem(celDraftStorageKey, JSON.stringify(next));
    }
  } catch {
    // Ignore storage restriction cleanly.
  }
}
