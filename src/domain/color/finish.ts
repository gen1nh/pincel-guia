import type { CatalogPaint } from './catalog';
import { colorDistance } from './match';

export type PaintFinish =
  | 'standard'
  | 'metallic'
  | 'wash'
  | 'contrast'
  | 'primer'
  | 'air';

export const paintFinishOrder: readonly PaintFinish[] = [
  'standard',
  'metallic',
  'wash',
  'contrast',
  'air',
  'primer',
];

const primerPattern = /\bprimer(s)?\b/i;
const washPattern = /\b(wash(es)?|shade|tone|ink|inktensity|glaze)\b/i;
const contrastPattern = /\b(xpress|speedpaint|contrast|instant colors)\b/i;
const metallicRangePattern =
  /\b(metal(\s+color|\s+n\s+alchemy)?|metallic|liquid\s+gold|true\s+metallic)\b/i;
const nonMetallicCompoundName =
  /\b(amarelo ouro|verde ouro|couro|golden (yellow|brown|ochre|olive|flesh|skin|sand)|gold (yellow|brown)|bronzed flesh|bronze (flesh|green)|steel legion|martian iron(crust|earth))\b/i;
const metallicNamePattern =
  /\b(silver|chrome|gun\s*metal|copper|leadbelcher|ironbreaker|iron warriors|iron hands|runefang|stormhost|mithril|retributor|auric|balthasar|sycorax|castellax|gehenna|liberator|relictor|thallax|valdor|screaming bell|warplock|gold|brass|bronze|steel|aluminium|aluminum|duraluminium|burnt iron|chain\s*mail|metallic|pewter|tin|prata|ouro|alum[ií]nio|cromo|aço)\b/i;
const airPattern = /\b(model air|game air|airbrush|warpaints air|air \(3rd gen\)|^air$)\b/i;

/**
 * Classifies a catalog paint into a hobby finish group from its manufacturer range
 * (and explicit metallic pigment naming when part of mixed ranges like Citadel Base/Layer).
 */
export function classifyPaintFinish(paint: Pick<CatalogPaint, 'range' | 'name'>): PaintFinish {
  const range = paint.range.trim();
  const name = paint.name.trim();
  if (primerPattern.test(range)) return 'primer';
  if (washPattern.test(range)) return 'wash';
  if (contrastPattern.test(range)) return 'contrast';
  if (
    metallicRangePattern.test(range) ||
    (!nonMetallicCompoundName.test(name) && metallicNamePattern.test(name))
  ) {
    return 'metallic';
  }
  if (airPattern.test(range)) return 'air';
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
    const prevScore = prev ? (prev.sameFinish ? prev.distance : prev.distance + 2.5) : Infinity;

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
