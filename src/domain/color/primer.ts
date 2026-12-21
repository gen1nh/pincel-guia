import { blendAppearance, layerCoverage } from './appearance';
import type { PaintOpacity } from './finish';

export const primers = [
  { name: 'Branco', hex: '#ffffff' },
  { name: 'Cinza', hex: '#808080' },
  { name: 'Preto', hex: '#151515' },
  { name: 'Marrom', hex: '#795548' },
] as const;

export type PrimerSetup = {
  hex: (typeof primers)[number]['hex'];
  layers: number;
  tested: boolean;
  /**
   * Fraction of the primer hidden by one coat of the paint, 0..1.
   * Optional and configurable per paint/recipe (learned from a dry
   * test) instead of one fixed value for every paint. When absent,
   * primerCoveragePerLayer falls back to the opacity-based default.
   */
  coveragePerLayer?: number;
  /** Probable opacity of the paint over this primer, when known. */
  opacity?: PaintOpacity;
};

export const defaultPrimer: PrimerSetup = {
  hex: primers[0].hex,
  layers: 1,
  tested: false,
};

/**
 * Default one-coat coverage by probable opacity. 0.65 is the value
 * the preview always used; semi-transparent and transparent paints
 * cover less per coat. These are starting points for a visual
 * approximation, not measurements.
 */
export const defaultCoverageByOpacity: Record<PaintOpacity, number> = {
  opaque: 0.65,
  'semi-transparent': 0.4,
  transparent: 0.22,
  unknown: 0.65,
};

export function primerCoveragePerLayer(
  setup: PrimerSetup,
  paintOpacity?: PaintOpacity,
): number {
  if (setup.coveragePerLayer !== undefined) return setup.coveragePerLayer;
  return defaultCoverageByOpacity[paintOpacity ?? setup.opacity ?? 'unknown'];
}

/**
 * Approximate appearance of a paint color over the chosen primer
 * after `setup.layers` coats, using the configured or
 * opacity-derived coverage. Artistic approximation only.
 */
export function appearanceOverPrimer(
  paintHex: string,
  setup: PrimerSetup,
  paintOpacity?: PaintOpacity,
): string {
  return blendAppearance(
    paintHex,
    setup.hex,
    layerCoverage(primerCoveragePerLayer(setup, paintOpacity), setup.layers),
  );
}

const opacities: readonly PaintOpacity[] = [
  'opaque',
  'semi-transparent',
  'transparent',
  'unknown',
];

export function isPrimerSetup(value: unknown): value is PrimerSetup {
  if (!value || typeof value !== 'object') return false;
  const { hex, layers, tested, coveragePerLayer, opacity } =
    value as PrimerSetup;
  return (
    primers.some((primer) => primer.hex === hex) &&
    Number.isInteger(layers) &&
    layers >= 1 &&
    layers <= 10 &&
    typeof tested === 'boolean' &&
    (coveragePerLayer === undefined ||
      (typeof coveragePerLayer === 'number' &&
        Number.isFinite(coveragePerLayer) &&
        coveragePerLayer >= 0 &&
        coveragePerLayer <= 1)) &&
    (opacity === undefined || opacities.includes(opacity))
  );
}
