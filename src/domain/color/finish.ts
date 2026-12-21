import { paintId, type CatalogPaint } from './catalog';
import { colorDistance } from './oklab';

export type PaintFinish =
  | 'standard'
  | 'metallic'
  | 'wash'
  | 'contrast'
  | 'primer'
  | 'air'
  | 'technical'
  | 'spray'
  | 'gloss';

export const paintFinishOrder: readonly PaintFinish[] = [
  'standard',
  'metallic',
  'wash',
  'contrast',
  'air',
  'primer',
  'technical',
  'spray',
  'gloss',
];

// Precedence matters and is checked against the real catalog in
// finish-catalog.test.ts. Range (the manufacturer line) usually decides
// the application method, so spray/air/primer ranges win over metallic
// naming — a metallic Model Air paint must appear in the Air filter.
// Product-type names (varnish, medium, texture, thinner) win over every
// range: a varnish is never a primer/wash/metallic paint, whatever line
// it was catalogued under.
const technicalNamePattern =
  /\b(varnish|verniz|texture|textura|thinner|retarder)\b/i;
// "Medium" the product ends the name (Gloss Medium, Speedpaint Medium,
// Medium Xpress); "Medium Green/Grey/Blue" is a shade adjective and
// must not turn dozens of ordinary paints technical.
const mediumProductPattern =
  /(?:\bmedium\s*$|\bmedium\s+xpress\b|\bmedium\s+-\d+-\s*$)/i;
const primerPattern = /\bprimer(s)?\b/i;
const washRangePattern = /\b(wash(es)?|shade|tone|ink|inktensity|glaze)\b/i;
const washNamePattern = /\bwash\b/i;
const contrastPattern = /\b(xpress|speedpaint|contrast|instant colors)\b/i;
const sprayPattern = /\bspray\b/i;
// Anchored: a trailing \b after "(3rd Gen)" never matches, which used
// to leave the whole AK Air (3rd Gen) line out of the Air filter.
const airPattern = /^(model air|game air|warpaints air|air|air \(3rd gen\))$/i;
const airbrushPattern = /\bairbrush\b/i;
const technicalRangePattern =
  /^(technical|dry|weathering fx|soil works|game color special fx|auxiliary \(3rd gen\))$/i;
const metallicRangePattern =
  /\b(metal(\s+color|\s+n\s+alchemy)?|metallic|liquid\s+gold|true\s+metallic)\b/i;
const nonMetallicCompoundName =
  /\b(amarelo ouro|verde ouro|couro|golden (yellow|brown|ochre|olive|flesh|skin|sand)|gold (yellow|brown)|bronzed flesh|bronze (flesh|green)|steel legion|martian iron(crust|earth))\b/i;
const metallicNamePattern =
  /\b(silver|chrome|gun\s*metal|copper|leadbelcher|ironbreaker|iron warriors|iron hands|runefang|stormhost|mithril|retributor|auric|balthasar|sycorax|castellax|gehenna|liberator|relictor|thallax|valdor|screaming bell|warplock|gold|brass|bronze|steel|aluminium|aluminum|duraluminium|burnt iron|chain\s*mail|plate\s*mail|metallic|metal|pewter|tin|prata|ouro|alum[ií]nio|cromo|aço)\b/i;
const glossRangePattern = /\bgloss\b/i;

/**
 * Classifies a catalog paint into a hobby finish group from its
 * manufacturer range and explicit product-type/metallic naming.
 * This is the display/filter grouping; classifyPaintPhysical below
 * is the stricter profile the mixing solver trusts.
 */
export function classifyPaintFinish(
  paint: Pick<CatalogPaint, 'range' | 'name'>,
): PaintFinish {
  const range = paint.range.trim();
  const name = paint.name.trim();
  if (technicalNamePattern.test(name) || mediumProductPattern.test(name))
    return 'technical';
  if (primerPattern.test(range) || primerPattern.test(name)) return 'primer';
  if (washRangePattern.test(range) || washNamePattern.test(name)) return 'wash';
  if (contrastPattern.test(range)) return 'contrast';
  if (sprayPattern.test(range)) return 'spray';
  if (airPattern.test(range) || airbrushPattern.test(range)) return 'air';
  if (technicalRangePattern.test(range)) return 'technical';
  if (
    metallicRangePattern.test(range) ||
    (!nonMetallicCompoundName.test(name) && metallicNamePattern.test(name))
  ) {
    return 'metallic';
  }
  if (glossRangePattern.test(range)) return 'gloss';
  return 'standard';
}

/** What the product physically is, beyond its display finish group. */
export type PaintUseKind =
  | 'standard'
  | 'air'
  | 'gloss'
  | 'metallic'
  | 'fluorescent'
  | 'transparent'
  | 'wash'
  | 'contrast'
  | 'primer'
  | 'spray'
  | 'technical';

export type PaintOpacity =
  'opaque' | 'semi-transparent' | 'transparent' | 'unknown';

/**
 * Physical profile used to decide whether a paint may enter a drop
 * recipe as a common pigment. It is a name/range heuristic over
 * catalog data, not a measurement: unknown stays unknown instead of
 * being invented.
 *
 * mixable:
 * - 'yes': ordinary pigmented paint, safe as a recipe ingredient.
 * - 'caution': pigmented but formulated for another application
 *   (airbrush-thin or gloss); usable, with a visible risk note.
 * - 'no': never a common ingredient — thinner, varnish, cleaner,
 *   medium, spray, primer, wash, contrast/speedpaint, metallic,
 *   fluorescent and transparent/clear products do not behave like
 *   opaque pigment in drops, whatever their digital HEX says.
 */
export type PaintPhysicalProfile = {
  finish: PaintFinish;
  useKind: PaintUseKind;
  opacity: PaintOpacity;
  mixable: 'yes' | 'caution' | 'no';
  metallic: boolean;
  fluorescent: boolean;
  transparent: boolean;
  spray: boolean;
  technical: boolean;
};

const cleanerPattern = /\bcleaner\b/i;
const fluorescentPattern = /fluorescen|fluorescente|\bneon\b|\bfluo\b/i;
const clearPattern = /\b(clear|transparent|transparente)\b/i;
const glazeInkNamePattern = /\b(glaze|ink)\b/i;
const clearTechnicalPattern = /\b(varnish|verniz|thinner|cleaner|retarder)\b/i;

const physicalCache = new WeakMap<
  object,
  { name: string; range: string; profile: PaintPhysicalProfile }
>();

export function classifyPaintPhysical(
  paint: Pick<CatalogPaint, 'range' | 'name'>,
): PaintPhysicalProfile {
  const cached = physicalCache.get(paint);
  if (cached && cached.name === paint.name && cached.range === paint.range) {
    return cached.profile;
  }
  const profile = classifyPaintPhysicalUncached(paint);
  physicalCache.set(paint, { name: paint.name, range: paint.range, profile });
  return profile;
}

function classifyPaintPhysicalUncached(
  paint: Pick<CatalogPaint, 'range' | 'name'>,
): PaintPhysicalProfile {
  const range = paint.range.trim();
  const name = paint.name.trim();
  const finish = classifyPaintFinish(paint);

  const technicalProduct =
    technicalNamePattern.test(name) ||
    mediumProductPattern.test(name) ||
    cleanerPattern.test(name);
  const spray = finish === 'spray' || sprayPattern.test(name);
  const fluorescent =
    fluorescentPattern.test(name) || fluorescentPattern.test(range);
  const metallic =
    metallicRangePattern.test(range) ||
    (!nonMetallicCompoundName.test(name) && metallicNamePattern.test(name));
  const clearNamed = clearPattern.test(name);
  const glazeInk = glazeInkNamePattern.test(name);
  const transparent =
    clearNamed ||
    glazeInk ||
    (technicalProduct && clearTechnicalPattern.test(name)) ||
    (technicalProduct && mediumProductPattern.test(name));

  // Precedence: a product-type name beats every range (a varnish in a
  // primer range is still varnish); application formats that cannot
  // be dosed in drops (spray, primer) beat pigment traits; pigment
  // traits that break the opaque-pigment model (metallic,
  // fluorescent, transparent, wash, contrast) beat air/gloss, so a
  // metallic or fluorescent airbrush paint is still not mixable.
  let useKind: PaintUseKind;
  if (technicalProduct || finish === 'technical') useKind = 'technical';
  else if (spray) useKind = 'spray';
  else if (finish === 'primer') useKind = 'primer';
  else if (finish === 'wash') useKind = 'wash';
  else if (finish === 'contrast') useKind = 'contrast';
  else if (metallic) useKind = 'metallic';
  else if (fluorescent) useKind = 'fluorescent';
  else if (transparent) useKind = 'transparent';
  else if (finish === 'air') useKind = 'air';
  else if (finish === 'gloss') useKind = 'gloss';
  else useKind = 'standard';

  const opacity: PaintOpacity =
    useKind === 'transparent' || (technicalProduct && transparent)
      ? 'transparent'
      : useKind === 'wash' || useKind === 'contrast' || glazeInk
        ? 'semi-transparent'
        : useKind === 'technical'
          ? 'unknown'
          : 'opaque';

  const mixable: PaintPhysicalProfile['mixable'] =
    useKind === 'standard'
      ? 'yes'
      : useKind === 'air' || useKind === 'gloss'
        ? 'caution'
        : 'no';

  return {
    finish,
    useKind,
    opacity,
    mixable,
    metallic,
    fluorescent,
    transparent,
    spray,
    technical: useKind === 'technical',
  };
}

/** Whether a paint may enter a drop recipe as a common pigment. */
export function isMixablePaint(
  paint: Pick<CatalogPaint, 'range' | 'name'>,
): boolean {
  return classifyPaintPhysical(paint).mixable !== 'no';
}

/**
 * Physical risk of a recipe's ingredient set: 'low' when every
 * ingredient is an ordinary paint, 'caution' when air/gloss paints
 * are involved, 'high' when a non-mixable product sneaks in (the
 * solver never produces those; assessMix reports them honestly).
 */
export type PaintMixRisk = 'low' | 'caution' | 'high' | 'unknown';

export function mixRiskForPaints(
  paints: readonly Pick<CatalogPaint, 'range' | 'name'>[],
): PaintMixRisk {
  if (!paints.length) return 'unknown';
  let risk: PaintMixRisk = 'low';
  for (const paint of paints) {
    const { mixable } = classifyPaintPhysical(paint);
    if (mixable === 'no') return 'high';
    if (mixable === 'caution') risk = 'caution';
  }
  return risk;
}

export type CrossBrandEquivalent = {
  paint: CatalogPaint;
  finish: PaintFinish;
  physical: PaintPhysicalProfile;
  sameFinish: boolean;
  distance: number;
  /**
   * The declared ranking criterion: distance plus a fixed penalty
   * when the finish differs from the source. Selection per brand and
   * final ordering both use this score, so the list order always
   * matches the criterion that chose each entry.
   */
  effectiveScore: number;
};

const DIFFERENT_FINISH_PENALTY = 2.5;
const MAX_EQUIVALENTS = 20;

/**
 * Finds closest cross-brand paint equivalents (up to one best match
 * per other brand), preferring same-finish paints unless another
 * brand's color is dramatically closer. Results are capped and
 * ordered by effectiveScore (then raw distance, then paint id for a
 * deterministic tie-break).
 */
export function findCrossBrandEquivalents(
  source: CatalogPaint,
  catalog: readonly CatalogPaint[],
  limit = 8,
): CrossBrandEquivalent[] {
  const sourceFinish = classifyPaintFinish(source);
  const byBrand = new Map<string, CrossBrandEquivalent>();

  for (const candidate of catalog) {
    if (candidate.brand === source.brand) continue;
    const distance = colorDistance(source.hex, candidate.hex);
    const finish = classifyPaintFinish(candidate);
    const sameFinish = finish === sourceFinish;
    const effectiveScore = sameFinish
      ? distance
      : distance + DIFFERENT_FINISH_PENALTY;
    const prev = byBrand.get(candidate.brand);
    if (
      !prev ||
      effectiveScore < prev.effectiveScore ||
      (effectiveScore === prev.effectiveScore &&
        (distance < prev.distance ||
          (distance === prev.distance &&
            paintId(candidate) < paintId(prev.paint))))
    ) {
      byBrand.set(candidate.brand, {
        paint: candidate,
        finish,
        physical: classifyPaintPhysical(candidate),
        sameFinish,
        distance,
        effectiveScore,
      });
    }
  }

  const cap = Math.max(0, Math.min(Math.trunc(limit) || 0, MAX_EQUIVALENTS));
  return [...byBrand.values()]
    .sort(
      (a, b) =>
        a.effectiveScore - b.effectiveScore ||
        a.distance - b.distance ||
        paintId(a.paint).localeCompare(paintId(b.paint)),
    )
    .slice(0, cap);
}
