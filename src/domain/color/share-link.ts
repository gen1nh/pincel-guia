import { isHexColor } from './hex-color';
import type { Preparation } from './dilution';
import type { PrimerSetup } from './primer';
import {
  isRecipeFormula,
  recipePaint,
  type RecipeFormula,
  type RecipePaint,
} from './saved-recipe';

type CompactMixPayload = {
  p: Array<[string, number, string, string, number?]>;
  t?: number;
  a?: Preparation['application'];
  d?: Preparation['diluent'];
  pr?: [string, number, boolean];
};

export type CelShareRegion = {
  hex: string;
  name?: string;
  brand?: string;
  contrast: number;
  temperature: number;
};

export type CelShareState = {
  mode?: '2d' | '3d';
  modelId?: string;
  region?: string;
  regions: Record<string, CelShareRegion>;
};

const MAX_PARAM_CHARS = 1800;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

function fromBase64Url(encoded: string): string | undefined {
  if (!encoded || encoded.length > MAX_PARAM_CHARS) return undefined;
  const padded = encoded
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return undefined;
  }
}

export function encodeMixShareParam(formula: RecipeFormula): string {
  const payload: CompactMixPayload = {
    p: formula.paints.map((paint) => {
      const tuple: [string, number, string, string, number?] = [
        paint.hex.toLowerCase(),
        paint.drops,
        paint.name.slice(0, 60),
        paint.brand.slice(0, 40),
      ];
      if (paint.tintingStrength !== undefined && paint.tintingStrength !== 1) {
        tuple.push(paint.tintingStrength);
      }
      return tuple;
    }),
  };
  if (formula.thinner > 0) payload.t = formula.thinner;
  if (formula.preparation?.application && formula.preparation.application !== 'color') {
    payload.a = formula.preparation.application;
  }
  if (formula.preparation?.diluent) payload.d = formula.preparation.diluent;
  if (formula.primer) {
    payload.pr = [
      formula.primer.hex,
      formula.primer.layers,
      formula.primer.tested,
    ];
  }
  return toBase64Url(JSON.stringify(payload));
}

export function decodeMixShareParam(param: string): RecipeFormula | undefined {
  const raw = fromBase64Url(param.trim());
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<CompactMixPayload>;
    if (!parsed || !Array.isArray(parsed.p) || !parsed.p.length || parsed.p.length > 16) {
      return undefined;
    }
    const paints: RecipePaint[] = parsed.p.map((row) => {
      if (!Array.isArray(row) || row.length < 4) {
        throw new Error('invalid');
      }
      const [hex, drops, name, brand, tintingStrength] = row;
      return recipePaint({
        hex: String(hex),
        drops: Number(drops),
        name: String(name),
        brand: String(brand),
        tintingStrength:
          typeof tintingStrength === 'number' ? tintingStrength : undefined,
      });
    });
    const primer: PrimerSetup | undefined = Array.isArray(parsed.pr)
      ? ({
          hex: String(parsed.pr[0]) as PrimerSetup['hex'],
          layers: Number(parsed.pr[1]),
          tested: Boolean(parsed.pr[2]),
        })
      : undefined;
    const preparation: Preparation | undefined =
      parsed.a || parsed.d
        ? {
            application: parsed.a ?? 'brush',
            ...(parsed.d ? { diluent: parsed.d } : {}),
          }
        : undefined;
    const candidate: RecipeFormula = {
      paints,
      thinner: typeof parsed.t === 'number' ? parsed.t : 0,
      hex: paints[0]!.hex,
      ...(preparation ? { preparation } : {}),
      ...(primer ? { primer } : {}),
    };
    return isRecipeFormula(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}

export function encodeCelShareParam(state: CelShareState): string {
  const regions: Record<string, [string, number, number, string?, string?]> = {};
  for (const [key, entry] of Object.entries(state.regions)) {
    if (!isHexColor(entry.hex)) continue;
    const tuple: [string, number, number, string?, string?] = [
      entry.hex.toLowerCase(),
      Math.round(entry.contrast * 100) / 100,
      Math.round(entry.temperature * 100) / 100,
    ];
    if (entry.name) tuple.push(entry.name.slice(0, 50));
    if (entry.brand) tuple.push(entry.brand.slice(0, 40));
    regions[key] = tuple;
  }
  const payload = {
    ...(state.mode ? { m: state.mode } : {}),
    ...(state.modelId ? { id: state.modelId.slice(0, 40) } : {}),
    ...(state.region ? { r: state.region.slice(0, 40) } : {}),
    s: regions,
  };
  return toBase64Url(JSON.stringify(payload));
}

export function decodeCelShareParam(param: string): CelShareState | undefined {
  const raw = fromBase64Url(param.trim());
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as {
      m?: unknown;
      id?: unknown;
      r?: unknown;
      s?: unknown;
    };
    if (!parsed || typeof parsed.s !== 'object' || !parsed.s) return undefined;
    const regions: Record<string, CelShareRegion> = {};
    for (const [key, row] of Object.entries(
      parsed.s as Record<string, unknown>,
    )) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const [hex, contrast, temperature, name, brand] = row;
      if (
        typeof hex !== 'string' ||
        !isHexColor(hex) ||
        typeof contrast !== 'number' ||
        !Number.isFinite(contrast) ||
        contrast < 0.2 ||
        contrast > 2 ||
        typeof temperature !== 'number' ||
        !Number.isFinite(temperature) ||
        temperature < -1 ||
        temperature > 1
      ) {
        continue;
      }
      regions[key] = {
        hex,
        contrast,
        temperature,
        ...(typeof name === 'string' && name.trim() ? { name: name.trim() } : {}),
        ...(typeof brand === 'string' && brand.trim()
          ? { brand: brand.trim() }
          : {}),
      };
    }
    if (!Object.keys(regions).length && typeof parsed.r !== 'string') {
      return undefined;
    }
    return {
      mode: parsed.m === '3d' ? '3d' : parsed.m === '2d' ? '2d' : undefined,
      modelId: typeof parsed.id === 'string' ? parsed.id : undefined,
      region: typeof parsed.r === 'string' ? parsed.r : undefined,
      regions,
    };
  } catch {
    return undefined;
  }
}

/**
 * Whether a shared mix is already the local draft (ignoring the derived
 * result hex). Opening someone else's link must ask before replacing a
 * different saved draft instead of overwriting it silently (17/12).
 */
export function mixFormulasEqual(
  a: RecipeFormula,
  b: RecipeFormula,
): boolean {
  if (a.thinner !== b.thinner || a.paints.length !== b.paints.length) {
    return false;
  }
  const paintKey = (paint: RecipePaint) =>
    JSON.stringify([
      paint.hex.toLowerCase(),
      paint.drops,
      paint.name,
      paint.brand,
      paint.tintingStrength ?? 1,
    ]);
  if (!a.paints.every((paint, index) => paintKey(paint) === paintKey(b.paints[index]!))) {
    return false;
  }
  const prepKey = (formula: RecipeFormula) =>
    JSON.stringify([
      formula.preparation?.application ?? 'color',
      formula.preparation?.diluent ?? null,
    ]);
  const primerKey = (formula: RecipeFormula) =>
    JSON.stringify(
      formula.primer
        ? [formula.primer.hex.toLowerCase(), formula.primer.layers, formula.primer.tested]
        : null,
    );
  return prepKey(a) === prepKey(b) && primerKey(a) === primerKey(b);
}

export type CelDraftSettingsLike = Partial<
  Record<
    string,
    {
      paint?: { hex: string };
      contrast: number;
      temperature: number;
    }
  >
>;

/** Whether shared cel tones already match the saved local draft. */
export function celShareMatchesDraft(
  share: Pick<CelShareState, 'regions'>,
  draftSettings: CelDraftSettingsLike,
): boolean {
  const shareKeys = Object.keys(share.regions);
  const draftKeys = Object.keys(draftSettings).filter(
    (key) => draftSettings[key],
  );
  if (shareKeys.length !== draftKeys.length) return false;
  return shareKeys.every((key) => {
    const shared = share.regions[key]!;
    const draft = draftSettings[key];
    return (
      draft !== undefined &&
      draft.paint?.hex.toLowerCase() === shared.hex.toLowerCase() &&
      draft.contrast === shared.contrast &&
      draft.temperature === shared.temperature
    );
  });
}
