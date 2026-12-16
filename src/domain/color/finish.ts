import type { CatalogPaint } from './catalog';
import { colorDistance } from './match';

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

export type CrossBrandEquivalent = {
  paint: CatalogPaint;
  finish: PaintFinish;
  sameFinish: boolean;
  distance: number;
};

/**
 * Finds closest cross-brand paint equivalents (up to one best match per other brand),
 * preferring same-finish paints unless another brand's color is dramatically closer.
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
    const effectiveScore = sameFinish ? distance : distance + 2.5;
    const prev = byBrand.get(candidate.brand);
    const prevScore = prev
      ? prev.sameFinish
        ? prev.distance
        : prev.distance + 2.5
      : Infinity;

    if (!prev || effectiveScore < prevScore) {
      byBrand.set(candidate.brand, {
        paint: candidate,
        finish,
        sameFinish,
        distance,
      });
    }
  }

  return [...byBrand.values()]
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}
