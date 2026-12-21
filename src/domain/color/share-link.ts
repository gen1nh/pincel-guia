import { isHexColor } from './hex-color';
import type { Preparation } from './dilution';
import type { PrimerSetup } from './primer';
import {
  isMixOriginNote,
  isRecipeFormula,
  recipePaint,
  type MixOriginNote,
  type RecipeFormula,
  type RecipePaint,
} from './saved-recipe';
import { mixPigments } from './spectral-mix';

/**
 * Share-link codec. Encode validates exactly the limits decode
 * enforces and throws a typed ShareLinkError instead of producing a
 * link that would fail (or silently truncate) on open. Decode stays
 * forgiving: malformed or oversized params return undefined, and
 * legacy v1 payloads (no result hex, no code/range/id) still open,
 * with the result hex rebuilt from the real mixture.
 */
export const shareLinkLimits = {
  maxParamChars: 1800,
  maxPaints: 16,
  maxNameChars: 80,
  maxBrandChars: 60,
  maxCodeChars: 40,
  maxRangeChars: 80,
  maxPaintIdChars: 300,
  maxCelRegions: 32,
  maxCelNameChars: 50,
  maxCelBrandChars: 40,
  maxCelKeyChars: 40,
} as const;

export type ShareLinkErrorCode =
  | 'invalid-formula'
  | 'too-many-paints'
  | 'field-too-long'
  | 'too-large'
  | 'invalid-cel-state';

export class ShareLinkError extends Error {
  readonly code: ShareLinkErrorCode;
  constructor(code: ShareLinkErrorCode, message: string) {
    super(message);
    this.name = 'ShareLinkError';
    this.code = code;
  }
}

type CompactPaintTuple = [
  string,
  number,
  string,
  string,
  (number | null)?,
  (string | null)?,
  (string | null)?,
  (string | null)?,
];

type CompactMixPayload = {
  v?: 2;
  p: CompactPaintTuple[];
  /** Result hex of the formula, preserved as shared. */
  h?: string;
  t?: number;
  a?: Preparation['application'];
  d?: Preparation['diluent'];
  pr?: [string, number, boolean, (number | null)?, (string | null)?];
  o?: MixOriginNote;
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

const MAX_PARAM_CHARS = shareLinkLimits.maxParamChars;

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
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

function assertFieldLength(
  value: string | undefined,
  max: number,
  field: string,
): void {
  if (value !== undefined && value.length > max) {
    throw new ShareLinkError(
      'field-too-long',
      `Share link field "${field}" exceeds ${max} characters`,
    );
  }
}

function encodeChecked(payload: unknown): string {
  const encoded = toBase64Url(JSON.stringify(payload));
  if (encoded.length > MAX_PARAM_CHARS) {
    throw new ShareLinkError(
      'too-large',
      `Share link exceeds ${MAX_PARAM_CHARS} characters`,
    );
  }
  return encoded;
}

/**
 * Encodes a mix formula for sharing, preserving each paint's
 * code/range/stable id, the formula result hex and its origin.
 * Throws ShareLinkError when the formula cannot round-trip within
 * the decode limits (too many paints, over-long fields, invalid
 * values, oversized param) instead of emitting a broken link.
 */
export function encodeMixShareParam(formula: RecipeFormula): string {
  if (!isRecipeFormula(formula)) {
    throw new ShareLinkError('invalid-formula', 'Invalid mix formula');
  }
  if (formula.paints.length > shareLinkLimits.maxPaints) {
    throw new ShareLinkError(
      'too-many-paints',
      `Share link supports at most ${shareLinkLimits.maxPaints} paints`,
    );
  }
  const payload: CompactMixPayload = {
    v: 2,
    h: formula.hex.toLowerCase(),
    p: formula.paints.map((paint) => {
      assertFieldLength(paint.name, shareLinkLimits.maxNameChars, 'name');
      assertFieldLength(paint.brand, shareLinkLimits.maxBrandChars, 'brand');
      assertFieldLength(paint.code, shareLinkLimits.maxCodeChars, 'code');
      assertFieldLength(paint.range, shareLinkLimits.maxRangeChars, 'range');
      assertFieldLength(
        paint.paintId,
        shareLinkLimits.maxPaintIdChars,
        'paintId',
      );
      const tuple: CompactPaintTuple = [
        paint.hex.toLowerCase(),
        paint.drops,
        paint.name,
        paint.brand,
        paint.tintingStrength !== undefined && paint.tintingStrength !== 1
          ? paint.tintingStrength
          : null,
        paint.code ?? null,
        paint.range ?? null,
        paint.paintId ?? null,
      ];
      while (tuple.length > 4 && tuple[tuple.length - 1] === null) {
        tuple.pop();
      }
      return tuple;
    }),
  };
  if (formula.thinner > 0) payload.t = formula.thinner;
  if (
    formula.preparation?.application &&
    formula.preparation.application !== 'color'
  ) {
    payload.a = formula.preparation.application;
  }
  if (formula.preparation?.diluent) payload.d = formula.preparation.diluent;
  if (formula.primer) {
    payload.pr = [
      formula.primer.hex,
      formula.primer.layers,
      formula.primer.tested,
      formula.primer.coveragePerLayer ?? null,
      formula.primer.opacity ?? null,
    ];
    while (
      payload.pr.length > 3 &&
      payload.pr[payload.pr.length - 1] === null
    ) {
      payload.pr.pop();
    }
  }
  if (formula.origin) payload.o = formula.origin;
  return encodeChecked(payload);
}

export function decodeMixShareParam(param: string): RecipeFormula | undefined {
  const raw = fromBase64Url(param.trim());
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as Partial<CompactMixPayload>;
    if (
      !parsed ||
      !Array.isArray(parsed.p) ||
      !parsed.p.length ||
      parsed.p.length > shareLinkLimits.maxPaints
    ) {
      return undefined;
    }
    const paints: RecipePaint[] = parsed.p.map((row) => {
      if (!Array.isArray(row) || row.length < 4 || row.length > 8) {
        throw new Error('invalid');
      }
      const [hex, drops, name, brand, tintingStrength, code, range, id] = row;
      if (
        typeof name !== 'string' ||
        name.length > shareLinkLimits.maxNameChars ||
        typeof brand !== 'string' ||
        brand.length > shareLinkLimits.maxBrandChars ||
        (code != null &&
          (typeof code !== 'string' ||
            code.length > shareLinkLimits.maxCodeChars)) ||
        (range != null &&
          (typeof range !== 'string' ||
            range.length > shareLinkLimits.maxRangeChars)) ||
        (id != null &&
          (typeof id !== 'string' ||
            id.length > shareLinkLimits.maxPaintIdChars))
      ) {
        throw new Error('invalid');
      }
      return recipePaint({
        hex: String(hex),
        drops: Number(drops),
        name,
        brand,
        tintingStrength:
          typeof tintingStrength === 'number' ? tintingStrength : undefined,
        code: typeof code === 'string' ? code : undefined,
        range: typeof range === 'string' ? range : undefined,
        paintId: typeof id === 'string' ? id : undefined,
      });
    });
    const primer: PrimerSetup | undefined = Array.isArray(parsed.pr)
      ? ({
          hex: String(parsed.pr[0]) as PrimerSetup['hex'],
          layers: Number(parsed.pr[1]),
          tested: Boolean(parsed.pr[2]),
          ...(typeof parsed.pr[3] === 'number'
            ? { coveragePerLayer: parsed.pr[3] }
            : {}),
          ...(typeof parsed.pr[4] === 'string'
            ? { opacity: parsed.pr[4] as PrimerSetup['opacity'] }
            : {}),
        } satisfies PrimerSetup)
      : undefined;
    const preparation: Preparation | undefined =
      parsed.a || parsed.d
        ? {
            application: parsed.a ?? 'brush',
            ...(parsed.d ? { diluent: parsed.d } : {}),
          }
        : undefined;
    // Result hex: the shared payload value when present and valid,
    // otherwise rebuilt from the real mixture — never just the
    // first paint's hex.
    const hex =
      typeof parsed.h === 'string' && isHexColor(parsed.h)
        ? parsed.h.toLowerCase()
        : mixPigments(
            paints.map((paint) => ({
              hex: paint.hex,
              drops: paint.drops,
              tintingStrength: paint.tintingStrength,
            })),
          );
    const candidate: RecipeFormula = {
      paints,
      thinner: typeof parsed.t === 'number' ? parsed.t : 0,
      hex,
      ...(preparation ? { preparation } : {}),
      ...(primer ? { primer } : {}),
      ...(parsed.o !== undefined && isMixOriginNote(parsed.o)
        ? { origin: parsed.o }
        : {}),
    };
    return isRecipeFormula(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Encodes cel-shading state with the same contract as the mix codec:
 * values decode would reject (bad hex, out-of-range contrast or
 * temperature, over-long fields, too many regions, oversized param)
 * throw ShareLinkError instead of being silently dropped/truncated.
 */
export function encodeCelShareParam(state: CelShareState): string {
  const entries = Object.entries(state.regions ?? {});
  if (entries.length > shareLinkLimits.maxCelRegions) {
    throw new ShareLinkError(
      'invalid-cel-state',
      `Share link supports at most ${shareLinkLimits.maxCelRegions} regions`,
    );
  }
  if (!entries.length && !state.region) {
    throw new ShareLinkError('invalid-cel-state', 'Empty cel share state');
  }
  if (state.mode !== undefined && state.mode !== '2d' && state.mode !== '3d') {
    throw new ShareLinkError('invalid-cel-state', 'Invalid cel mode');
  }
  assertFieldLength(state.modelId, shareLinkLimits.maxCelKeyChars, 'modelId');
  assertFieldLength(state.region, shareLinkLimits.maxCelKeyChars, 'region');
  const regions: Record<string, [string, number, number, string?, string?]> =
    {};
  for (const [key, entry] of entries) {
    assertFieldLength(key, shareLinkLimits.maxCelKeyChars, 'region key');
    assertFieldLength(entry.name, shareLinkLimits.maxCelNameChars, 'name');
    assertFieldLength(entry.brand, shareLinkLimits.maxCelBrandChars, 'brand');
    if (
      !isHexColor(entry.hex) ||
      !Number.isFinite(entry.contrast) ||
      entry.contrast < 0.2 ||
      entry.contrast > 2 ||
      !Number.isFinite(entry.temperature) ||
      entry.temperature < -1 ||
      entry.temperature > 1
    ) {
      throw new ShareLinkError(
        'invalid-cel-state',
        `Invalid cel region "${key}"`,
      );
    }
    const tuple: [string, number, number, string?, string?] = [
      entry.hex.toLowerCase(),
      Math.round(entry.contrast * 100) / 100,
      Math.round(entry.temperature * 100) / 100,
    ];
    if (entry.name) tuple.push(entry.name);
    if (entry.brand) {
      if (!entry.name) tuple.push('');
      tuple.push(entry.brand);
    }
    regions[key] = tuple;
  }
  const payload = {
    ...(state.mode ? { m: state.mode } : {}),
    ...(state.modelId ? { id: state.modelId } : {}),
    ...(state.region ? { r: state.region } : {}),
    s: regions,
  };
  return encodeChecked(payload);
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
    const regionEntries = Object.entries(parsed.s as Record<string, unknown>);
    if (regionEntries.length > shareLinkLimits.maxCelRegions) return undefined;
    const regions: Record<string, CelShareRegion> = {};
    for (const [key, row] of regionEntries) {
      if (key.length > shareLinkLimits.maxCelKeyChars) continue;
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
        temperature > 1 ||
        (typeof name === 'string' &&
          name.length > shareLinkLimits.maxCelNameChars) ||
        (typeof brand === 'string' &&
          brand.length > shareLinkLimits.maxCelBrandChars)
      ) {
        continue;
      }
      regions[key] = {
        hex,
        contrast,
        temperature,
        ...(typeof name === 'string' && name.trim()
          ? { name: name.trim() }
          : {}),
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
export function mixFormulasEqual(a: RecipeFormula, b: RecipeFormula): boolean {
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
      paint.code ?? null,
      paint.range ?? null,
      paint.paintId ?? null,
    ]);
  if (
    !a.paints.every(
      (paint, index) => paintKey(paint) === paintKey(b.paints[index]!),
    )
  ) {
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
        ? [
            formula.primer.hex.toLowerCase(),
            formula.primer.layers,
            formula.primer.tested,
            formula.primer.coveragePerLayer ?? null,
            formula.primer.opacity ?? null,
          ]
        : null,
    );
  const originKey = (formula: RecipeFormula) =>
    JSON.stringify(formula.origin ?? null);
  return (
    prepKey(a) === prepKey(b) &&
    primerKey(a) === primerKey(b) &&
    originKey(a) === originKey(b)
  );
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
