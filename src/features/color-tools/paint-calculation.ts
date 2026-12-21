import type { CatalogPaint } from '../../domain/color/catalog';
import { paintKey } from '../../domain/color/catalog';
import { correctMix } from '../../domain/color/correct';
import {
  classifyPaintFinish,
  type PaintFinish,
} from '../../domain/color/finish';
import * as finishModule from '../../domain/color/finish';
import {
  matchPaints,
  mixSelectedPaints,
  reverseMix,
} from '../../domain/color/match';
import * as matchModule from '../../domain/color/match';

/**
 * Adapter between the reference UI and the color domain.
 *
 * The integrated domain contract adds stable paint identity and
 * provenance (id/source/sourceBlob/hexConfidence), physical
 * classification (classifyPaintPhysical), richer mix results
 * (confidence, reachable, errorDirection, physicalRisk),
 * findUnlockPaint and adjustTargetForFeedback. This module probes
 * those exports when they exist and otherwise derives only
 * presentation-level fallbacks from the current domain results, so
 * the UI compiles and behaves honestly both before and after the
 * domain integration lands. It never reimplements the solver: every
 * recipe still comes from reverseMix/mixSelectedPaints.
 */

export type PaintLike = CatalogPaint & {
  id?: string;
  source?: string;
  sourceBlob?: string;
  hexConfidence?: string | number;
};

export type MixConfidence = 'good' | 'approximation' | 'far';

export type ErrorDirectionKey =
  | 'lighter'
  | 'darker'
  | 'moreVivid'
  | 'lessSaturated'
  | 'warmer'
  | 'cooler'
  | 'close';

export type PhysicalInfo = {
  finish: PaintFinish | string;
  useKind: string;
  opacity: string;
  mixable: boolean;
  /** Domain mixable === 'caution' (air/gloss): usable with a risk note. */
  caution: boolean;
  metallic: boolean;
  fluorescent: boolean;
  transparent: boolean;
  spray: boolean;
  technical: boolean;
};

export type MixRecipeResult = {
  ingredients: { paint: CatalogPaint; drops: number }[];
  hex: string;
  distance: number;
  score: number;
  confidence: MixConfidence;
  reachable: boolean;
  errorDirection: ErrorDirectionKey[];
  totalDrops: number;
  physicalRisk: boolean;
};

export type UnlockResult = {
  paint: CatalogPaint;
  recipe?: MixRecipeResult;
  distance?: number;
  improvement?: number;
};

export type DryTestFeedback =
  'lighter' | 'darker' | 'moreVivid' | 'lessSaturated' | 'warmer' | 'cooler';

export type MixSearchRequest = {
  type: 'mix';
  target: string;
  paints: CatalogPaint[];
  selected: boolean;
  advanced: boolean;
};

export type CorrectionRequest = {
  type: 'correction';
  current: string;
  target: string;
  drops: number;
  paints: CatalogPaint[];
};

export type UnlockRequest = {
  type: 'unlock';
  target: string;
  owned: CatalogPaint[];
  catalog: CatalogPaint[];
  currentDistance?: number;
};

export type FeedbackRequest = {
  type: 'feedback';
  target: string;
  paints: CatalogPaint[];
  feedback: DryTestFeedback;
};

export type CorrectionCalculationResult = {
  adjustments: ReturnType<typeof correctMix>;
  freshRecipes: MixRecipeResult[];
  closestPaint?: { paint: CatalogPaint; distance: number };
};

export type FeedbackCalculationResult = {
  adjustedTarget: string;
  recipes: MixRecipeResult[];
};

export type PaintCalculation =
  MixSearchRequest | CorrectionRequest | UnlockRequest | FeedbackRequest;

export type PaintCalculationResult<T extends PaintCalculation> =
  T extends CorrectionRequest
    ? CorrectionCalculationResult
    : T extends UnlockRequest
      ? UnlockResult | null
      : T extends FeedbackRequest
        ? FeedbackCalculationResult
        : MixRecipeResult[];

/* Optional domain contract probing */

type DomainExtras = {
  classifyPaintPhysical?: (paint: CatalogPaint) => Record<string, unknown>;
  colorErrorDirection?: (target: string, result: string) => unknown;
  closenessKey?: (distance: number) => unknown;
  findUnlockPaint?: (
    target: string,
    owned: readonly CatalogPaint[],
    catalog: readonly CatalogPaint[],
  ) => unknown;
  adjustTargetForFeedback?: (target: string, feedback: unknown) => unknown;
  assessMix?: (...args: unknown[]) => unknown;
};

const extras: DomainExtras = {
  ...(finishModule as DomainExtras),
  ...(matchModule as DomainExtras),
};

function isHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function normalizeHexParam(raw: string | null | undefined) {
  if (!raw) return undefined;
  const clean = raw.trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(clean) ? `#${clean.toLowerCase()}` : undefined;
}

/** Stable identity for UI lists/session restore (domain id when present). */
export function paintIdentity(paint: PaintLike): string {
  return paint.id ? `id:${paint.id}` : paintKey(paint);
}

/* Physical classification (presentation fallback) */

export function physicalInfo(paint: CatalogPaint): PhysicalInfo {
  const finish = classifyPaintFinish(paint);
  const fallback: PhysicalInfo = {
    finish,
    useKind: finish,
    opacity:
      finish === 'wash' || finish === 'contrast'
        ? 'semi-transparent'
        : finish === 'gloss' || finish === 'technical'
          ? 'transparent'
          : 'opaque',
    mixable: finish === 'standard' || finish === 'air' || finish === 'gloss',
    caution: finish === 'air' || finish === 'gloss',
    metallic: finish === 'metallic',
    fluorescent: /fluor|neon/i.test(`${paint.range} ${paint.name}`),
    transparent:
      finish === 'wash' || finish === 'contrast' || finish === 'technical',
    spray: finish === 'spray',
    technical: finish === 'technical',
  };
  try {
    const physical = extras.classifyPaintPhysical?.(paint);
    if (physical && typeof physical === 'object') {
      const mixable = physical.mixable;
      return {
        ...fallback,
        finish: String(physical.finish ?? fallback.finish),
        useKind: String(physical.useKind ?? fallback.useKind),
        opacity: String(physical.opacity ?? fallback.opacity),
        mixable: mixable === 'yes' || mixable === 'caution' || mixable === true,
        caution: mixable === 'caution',
        metallic: Boolean(physical.metallic ?? fallback.metallic),
        fluorescent: Boolean(physical.fluorescent ?? fallback.fluorescent),
        transparent: Boolean(physical.transparent ?? fallback.transparent),
        spray: Boolean(physical.spray ?? fallback.spray),
        technical: Boolean(physical.technical ?? fallback.technical),
      };
    }
  } catch {
    /* fall through to the finish-based presentation fallback */
  }
  return fallback;
}

/* Confidence, closeness and error direction */

export function confidenceFromDistance(distance: number): MixConfidence {
  if (distance <= 4) return 'good';
  if (distance <= 10) return 'approximation';
  return 'far';
}

export type ClosenessKey = 'veryClose' | 'close' | 'approximation' | 'far';

export function closenessKeyFor(distance: number): ClosenessKey {
  try {
    const key = extras.closenessKey?.(distance);
    if (key === 'very-close' || key === 'veryClose') return 'veryClose';
    if (key === 'close' || key === 'good') return 'close';
    if (key === 'approximation' || key === 'far') return key;
  } catch {
    /* presentation fallback below */
  }
  if (distance <= 2.5) return 'veryClose';
  if (distance <= 6) return 'close';
  if (distance <= 10) return 'approximation';
  return 'far';
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  ) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const delta = max - min;
  if (!delta) return { h: 0, s: 0, l };
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * Math.max(0, Math.min(1, s));
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = Math.max(0, Math.min(1, l)) - c / 2;
  const [r, g, b] =
    hue < 60
      ? [c, x, 0]
      : hue < 120
        ? [x, c, 0]
        : hue < 180
          ? [0, c, x]
          : hue < 240
            ? [0, x, c]
            : hue < 300
              ? [x, 0, c]
              : [c, 0, x];
  return (
    '#' +
    [r + m, g + m, b + m]
      .map((channel) =>
        Math.round(Math.max(0, Math.min(1, channel)) * 255)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

const directionSynonyms: Record<string, ErrorDirectionKey> = {
  lighter: 'lighter',
  darker: 'darker',
  vivid: 'moreVivid',
  morevivid: 'moreVivid',
  muted: 'lessSaturated',
  moremuted: 'lessSaturated',
  lesssaturated: 'lessSaturated',
  warmer: 'warmer',
  cooler: 'cooler',
  close: 'close',
  none: 'close',
};

function normalizeDirection(raw: unknown): ErrorDirectionKey[] | undefined {
  // Domain ColorErrorDirection object shape.
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const direction = raw as Record<string, unknown>;
    if (
      'lightness' in direction ||
      'chroma' in direction ||
      'warmth' in direction
    ) {
      const keys: ErrorDirectionKey[] = [];
      const push = (value: unknown) => {
        const key =
          directionSynonyms[
            String(value ?? '')
              .replace(/[^a-z]/gi, '')
              .toLowerCase()
          ];
        if (key && key !== 'close' && !keys.includes(key)) keys.push(key);
      };
      push(direction.lightness);
      push(direction.chroma);
      push(direction.warmth);
      return keys.length ? keys : ['close'];
    }
  }
  const values = Array.isArray(raw) ? raw : [raw];
  const keys: ErrorDirectionKey[] = [];
  for (const value of values) {
    const text =
      typeof value === 'string'
        ? value
        : value && typeof value === 'object'
          ? String(
              (value as { key?: unknown; direction?: unknown }).key ??
                (value as { direction?: unknown }).direction ??
                '',
            )
          : '';
    const key = directionSynonyms[text.replace(/[^a-z]/gi, '').toLowerCase()];
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys.length ? keys : undefined;
}

/**
 * How the predicted mix misses the target, as translatable keys.
 * Positive reading: "lighter" means the mix is lighter than the target.
 */
export function errorDirectionFor(
  target: string,
  result: string,
): ErrorDirectionKey[] {
  try {
    const fromDomain = normalizeDirection(
      extras.colorErrorDirection?.(target, result),
    );
    if (fromDomain) return fromDomain;
  } catch {
    /* presentation fallback below */
  }
  if (!isHex(target) || !isHex(result)) return ['close'];
  const wanted = hexToHsl(target);
  const got = hexToHsl(result);
  const keys: ErrorDirectionKey[] = [];
  if (got.l - wanted.l > 0.045) keys.push('lighter');
  else if (wanted.l - got.l > 0.045) keys.push('darker');
  if (got.s - wanted.s > 0.09) keys.push('moreVivid');
  else if (wanted.s - got.s > 0.09) keys.push('lessSaturated');
  if (wanted.s > 0.12 && got.s > 0.12) {
    let hueDelta = got.h - wanted.h;
    if (hueDelta > 180) hueDelta -= 360;
    if (hueDelta < -180) hueDelta += 360;
    const warmAxis = Math.cos(((wanted.h - 35) * Math.PI) / 180);
    if (Math.abs(hueDelta) > 14 && Math.abs(warmAxis) > 0.35) {
      keys.push(hueDelta * warmAxis > 0 ? 'cooler' : 'warmer');
    }
  }
  return keys.length ? keys : ['close'];
}

/* Recipe normalization */

type RawRecipe = {
  ingredients: { paint: CatalogPaint; drops: number }[];
  hex: string;
  distance: number;
  score?: number;
  confidence?: MixConfidence;
  reachable?: boolean;
  errorDirection?: unknown;
  totalDrops?: number;
  physicalRisk?: boolean | string;
};

export function normalizeRecipe(
  raw: RawRecipe,
  target: string,
): MixRecipeResult {
  const confidence = raw.confidence ?? confidenceFromDistance(raw.distance);
  const totalDrops =
    raw.totalDrops ??
    raw.ingredients.reduce((sum, item) => sum + item.drops, 0);
  const physicalRisk =
    typeof raw.physicalRisk === 'boolean'
      ? raw.physicalRisk
      : typeof raw.physicalRisk === 'string'
        ? raw.physicalRisk === 'caution' || raw.physicalRisk === 'high'
        : raw.ingredients.some((item) => {
            const info = physicalInfo(item.paint);
            return (
              !info.mixable || info.caution || info.metallic || info.fluorescent
            );
          });
  return {
    ingredients: raw.ingredients,
    hex: raw.hex,
    distance: raw.distance,
    score: raw.score ?? raw.distance,
    confidence,
    reachable: raw.reachable ?? confidence !== 'far',
    errorDirection:
      normalizeDirection(raw.errorDirection) ??
      errorDirectionFor(target, raw.hex),
    totalDrops,
    physicalRisk,
  };
}

/** Distinct alternatives: same ingredient set or same predicted hex once. */
export function distinctRecipes(
  recipes: readonly MixRecipeResult[],
  limit = 5,
): MixRecipeResult[] {
  const seenSets = new Set<string>();
  const seenHex = new Set<string>();
  const out: MixRecipeResult[] = [];
  for (const recipe of [...recipes].sort((a, b) => a.score - b.score)) {
    const setKey = recipe.ingredients
      .map((item) => paintIdentity(item.paint))
      .sort()
      .join('|');
    if (seenSets.has(setKey) || seenHex.has(recipe.hex.toLowerCase())) {
      continue;
    }
    seenSets.add(setKey);
    seenHex.add(recipe.hex.toLowerCase());
    out.push(recipe);
    if (out.length >= limit) break;
  }
  return out;
}

function solveMix(request: MixSearchRequest): MixRecipeResult[] {
  let raw: RawRecipe[] = [];
  if (request.selected) {
    raw = mixSelectedPaints(request.target, request.paints) as RawRecipe[];
    if (!raw.length && request.paints.length === 4) {
      // Pre-integration domain solver caps selected mixes at 3 paints;
      // search every 3-paint subset with the same domain function
      // instead of duplicating solver logic here.
      for (let skip = 0; skip < 4; skip += 1) {
        const subset = request.paints.filter((_, index) => index !== skip);
        raw.push(...(mixSelectedPaints(request.target, subset) as RawRecipe[]));
      }
    }
  } else {
    raw = reverseMix(
      request.target,
      request.paints,
      request.advanced,
    ) as RawRecipe[];
  }
  return distinctRecipes(
    raw.map((recipe) => normalizeRecipe(recipe, request.target)),
  );
}

/* Unlock-one-paint */

function normalizeUnlock(raw: unknown, target: string): UnlockResult | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  const paint = (
    'paint' in candidate
      ? candidate.paint
      : 'unlockPaint' in candidate
        ? candidate.unlockPaint
        : 'candidate' in candidate
          ? candidate.candidate
          : candidate
  ) as CatalogPaint | undefined;
  if (!paint || typeof paint.hex !== 'string' || !paint.name) return null;
  const rawRecipe = (candidate.recipe ?? candidate.mix) as
    RawRecipe | undefined;
  const recipe =
    rawRecipe && Array.isArray(rawRecipe.ingredients)
      ? normalizeRecipe(rawRecipe, target)
      : undefined;
  const distance =
    typeof candidate.distance === 'number'
      ? candidate.distance
      : typeof candidate.resultingDistance === 'number'
        ? candidate.resultingDistance
        : recipe?.distance;
  const improvement =
    typeof candidate.improvement === 'number'
      ? candidate.improvement
      : undefined;
  return { paint, recipe, distance, improvement };
}

function solveUnlock(request: UnlockRequest): UnlockResult | null {
  try {
    const fromDomain = extras.findUnlockPaint?.(
      request.target,
      request.owned,
      request.catalog,
    );
    const normalized = normalizeUnlock(fromDomain, request.target);
    if (normalized) return normalized;
    if (fromDomain !== undefined) return null;
  } catch {
    /* fall through to the solver-based fallback */
  }
  // Fallback: try catalog paints closest to the target (mixable first)
  // as the single addition to the owned pool, keeping the addition
  // whose best domain recipe improves the most. Runs in the worker.
  const ownedKeys = new Set(request.owned.map(paintIdentity));
  const candidates = matchPaints(request.target, request.catalog, 24)
    .map((entry) => entry.paint)
    .filter((paint) => !ownedKeys.has(paintIdentity(paint)))
    .sort(
      (a, b) =>
        Number(physicalInfo(b).mixable) - Number(physicalInfo(a).mixable),
    )
    .slice(0, 8);
  let best: UnlockResult | null = null;
  for (const paint of candidates) {
    const recipes = distinctRecipes(
      (
        reverseMix(request.target, [...request.owned, paint]) as RawRecipe[]
      ).map((recipe) => normalizeRecipe(recipe, request.target)),
      5,
    );
    const recipe = recipes.find((entry) =>
      entry.ingredients.some(
        (item) => paintIdentity(item.paint) === paintIdentity(paint),
      ),
    );
    if (!recipe) continue;
    if (!best || recipe.distance < (best.distance ?? Infinity)) {
      best = {
        paint,
        recipe,
        distance: recipe.distance,
        improvement:
          request.currentDistance !== undefined
            ? request.currentDistance - recipe.distance
            : undefined,
      };
    }
  }
  return best;
}

/* Dry-test feedback */

/** Domain TestFeedback values differ for vivid/muted. */
export function domainFeedback(feedback: DryTestFeedback): string {
  return feedback === 'moreVivid'
    ? 'vivid'
    : feedback === 'lessSaturated'
      ? 'muted'
      : feedback;
}

function fallbackAdjustTarget(
  target: string,
  feedback: DryTestFeedback,
): string {
  const { h, s, l } = hexToHsl(target);
  switch (feedback) {
    case 'lighter':
      return hslToHex(h, s, Math.min(0.96, l + 0.07));
    case 'darker':
      return hslToHex(h, s, Math.max(0.04, l - 0.07));
    case 'moreVivid':
      return hslToHex(h, Math.min(1, s + 0.14), l);
    case 'lessSaturated':
      return hslToHex(h, Math.max(0, s - 0.14), l);
    case 'warmer':
      return hslToHex(h + (h > 180 ? 12 : -8), Math.min(1, s + 0.03), l);
    case 'cooler':
      return hslToHex(h + (h > 180 ? -12 : 10), s, l);
  }
}

export function adjustTarget(
  target: string,
  feedback: DryTestFeedback,
): string {
  const adjust = extras.adjustTargetForFeedback;
  if (adjust) {
    for (const shape of [
      domainFeedback(feedback),
      feedback,
      { kind: domainFeedback(feedback) },
      { type: domainFeedback(feedback) },
    ]) {
      try {
        const adjusted = adjust(target, shape);
        if (isHex(adjusted)) return adjusted.toLowerCase();
        if (
          adjusted &&
          typeof adjusted === 'object' &&
          isHex((adjusted as { hex?: unknown }).hex)
        ) {
          return (adjusted as { hex: string }).hex.toLowerCase();
        }
      } catch {
        /* try the next shape */
      }
    }
  }
  return fallbackAdjustTarget(target, feedback);
}

/* Scaling helpers for the dry test */

export function scaleDrops(drops: number, factor: number): number {
  return Math.max(1, Math.round(drops * factor));
}

export function simplifiedParts(drops: readonly number[]): number[] {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const divisor = drops.reduce((acc, value) => gcd(acc, value), 0) || 1;
  return drops.map((value) => value / divisor);
}

export function calculatePaint(request: PaintCalculation) {
  if (request.type === 'correction') {
    const adjustments = correctMix(
      request.current,
      request.target,
      request.drops,
      request.paints,
    );
    const freshRecipes = distinctRecipes(
      (reverseMix(request.target, request.paints, true) as RawRecipe[]).map(
        (recipe) => normalizeRecipe(recipe, request.target),
      ),
    );
    const closestPaint = matchPaints(request.target, request.paints, 1)[0];
    return {
      adjustments,
      freshRecipes,
      closestPaint,
    } satisfies CorrectionCalculationResult;
  }
  if (request.type === 'unlock') return solveUnlock(request);
  if (request.type === 'feedback') {
    const adjustedTarget = adjustTarget(request.target, request.feedback);
    const recipes = solveMix({
      type: 'mix',
      target: adjustedTarget,
      paints: request.paints,
      selected: true,
      advanced: true,
    });
    return { adjustedTarget, recipes } satisfies FeedbackCalculationResult;
  }
  return solveMix(request);
}

/* Persistent worker protocol (shared by hook and worker) */

export type PoolRef = { __pool: number };

export type WirePaintCalculation = Omit<
  PaintCalculation,
  'paints' | 'owned' | 'catalog'
> & {
  paints?: CatalogPaint[] | PoolRef;
  owned?: CatalogPaint[] | PoolRef;
  catalog?: CatalogPaint[] | PoolRef;
};

export type PaintWorkerMessage =
  | { kind: 'pool'; poolId: number; paints: CatalogPaint[] }
  | { kind: 'cancel'; id: number }
  | { kind: 'calculate'; id: number; request: WirePaintCalculation };

export type PaintWorkerReply =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string };

/**
 * CatalogPaint -> RecipePaint for the Mixer. Strips catalog-only
 * fields (string id, provenance) that would clash with the mixer's
 * numeric row id, preserving the stable id as paintId.
 */
export function toRecipePaint(
  paint: PaintLike,
  drops: number,
): {
  name: string;
  brand: string;
  hex: string;
  drops: number;
  code?: string;
  range?: string;
  paintId?: string;
} {
  return {
    name: paint.name,
    brand: paint.brand,
    hex: paint.hex,
    drops,
    code: paint.code,
    range: paint.range,
    ...(paint.id ? { paintId: paint.id } : {}),
  };
}
