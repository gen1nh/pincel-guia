/**
 * Rough paint-usage estimate for a piece, in drops of the ready mix.
 *
 * This is a planning approximation, never a physical measurement: the
 * painted area is guessed from the piece height (or typed directly),
 * and the coverage per drop is an editable starting point because it
 * changes with the paint, the dilution, the brush or airbrush and the
 * hand. The UI must present the result as an estimate to prepare a
 * little more than the minimum, not as an exact quantity.
 */

export type PieceSize = {
  /** Preset the person picked, when the size came from one. */
  presetId?: PiecePresetId;
  /** Piece height in centimetres, when informed. */
  heightCm?: number;
  /** Approximate painted surface in cm². The editable basis. */
  areaCm2: number;
  /** Number of coats of this mix over that area. */
  coats: number;
  /** cm² one drop of the ready mix covers per coat. Editable. */
  coverageCm2PerDrop: number;
  /** Extra percentage for palette loss, tests and touch-ups. */
  wastePercent: number;
};

export type PiecePresetId =
  'miniatura' | 'miniatura-grande' | 'busto' | 'figura' | 'peca-grande';

export type PiecePreset = {
  id: PiecePresetId;
  label: string;
  heightCm: number;
  areaCm2: number;
};

/**
 * Starting points only. Areas follow roughly 2 × height², which lands
 * near 20 cm² for a 32 mm miniature and near 200 cm² for a 10 cm bust;
 * a bulky or slim piece moves away from that, so the area stays
 * editable next to the preset.
 */
export const piecePresets: readonly PiecePreset[] = [
  { id: 'miniatura', label: 'Miniatura 32 mm', heightCm: 3.2, areaCm2: 20 },
  {
    id: 'miniatura-grande',
    label: 'Miniatura grande / monstro',
    heightCm: 5,
    areaCm2: 50,
  },
  { id: 'busto', label: 'Busto 10 cm', heightCm: 10, areaCm2: 200 },
  { id: 'figura', label: 'Figura 18 cm', heightCm: 18, areaCm2: 650 },
  {
    id: 'peca-grande',
    label: 'Peça grande 30 cm',
    heightCm: 30,
    areaCm2: 1800,
  },
];

/**
 * Editable defaults, shown in the UI as the basis of the account:
 * one drop of ready mix covering about 6 cm² per coat with a brush,
 * plus 20% for what stays on the palette and for touch-ups.
 */
export const defaultPieceSize: PieceSize = {
  presetId: 'miniatura',
  heightCm: 3.2,
  areaCm2: 20,
  coats: 2,
  coverageCm2PerDrop: 6,
  wastePercent: 20,
};

/** Area guess from height alone, same rule the presets follow. */
export function areaFromHeightCm(heightCm: number): number {
  if (!Number.isFinite(heightCm) || heightCm <= 0) return 0;
  return Math.round(2 * heightCm * heightCm);
}

const presetIds: readonly PiecePresetId[] = piecePresets.map(
  (preset) => preset.id,
);

export function isPieceSize(value: unknown): value is PieceSize {
  if (!value || typeof value !== 'object') return false;
  const piece = value as PieceSize;
  return (
    (piece.presetId === undefined || presetIds.includes(piece.presetId)) &&
    (piece.heightCm === undefined ||
      (Number.isFinite(piece.heightCm) &&
        piece.heightCm > 0 &&
        piece.heightCm <= 500)) &&
    Number.isFinite(piece.areaCm2) &&
    piece.areaCm2 > 0 &&
    piece.areaCm2 <= 100000 &&
    Number.isSafeInteger(piece.coats) &&
    piece.coats >= 1 &&
    piece.coats <= 20 &&
    Number.isFinite(piece.coverageCm2PerDrop) &&
    piece.coverageCm2PerDrop > 0 &&
    piece.coverageCm2PerDrop <= 100 &&
    Number.isFinite(piece.wastePercent) &&
    piece.wastePercent >= 0 &&
    piece.wastePercent <= 200
  );
}

export type UsageComponent = {
  /** Drops of this component in the current recipe proportion. */
  drops: number;
};

export type UsageEstimate = {
  /** Exact drops of ready mix before rounding, waste included. */
  totalExact: number;
  /** Per paint, same order as the input: exact and rounded up. */
  paints: { exact: number; rounded: number }[];
  /** Diluent share, following the recipe proportion. */
  thinner: { exact: number; rounded: number };
  /** Rounded paint drops to prepare (sum of the rounded paints). */
  paintRounded: number;
  /** Rounded total to prepare: paints plus diluent. */
  totalRounded: number;
};

/**
 * Splits the estimated ready-mix drops across the recipe components,
 * keeping the proportion the person already mixed (paints and
 * diluent). Each component rounds up so the prepared amount is never
 * below the estimate, and every paint keeps at least one drop so the
 * proportion can actually be mixed.
 */
export function estimatePaintUsage(
  piece: PieceSize,
  paints: readonly UsageComponent[],
  thinnerDrops: number,
): UsageEstimate {
  if (
    !isPieceSize(piece) ||
    !paints.length ||
    paints.some(
      (paint) => !Number.isSafeInteger(paint.drops) || paint.drops < 1,
    ) ||
    !Number.isSafeInteger(thinnerDrops) ||
    thinnerDrops < 0
  )
    throw new RangeError('Invalid paint usage estimate');

  const totalExact =
    ((piece.areaCm2 * piece.coats) / piece.coverageCm2PerDrop) *
    (1 + piece.wastePercent / 100);
  const recipeTotal =
    paints.reduce((sum, paint) => sum + paint.drops, 0) + thinnerDrops;
  const share = (drops: number) => (totalExact * drops) / recipeTotal;

  const paintEstimates = paints.map((paint) => {
    const exact = share(paint.drops);
    return { exact, rounded: Math.max(1, Math.ceil(exact)) };
  });
  const thinnerExact = share(thinnerDrops);
  const thinner = {
    exact: thinnerExact,
    rounded: thinnerDrops > 0 ? Math.ceil(thinnerExact) : 0,
  };
  const paintRounded = paintEstimates.reduce(
    (sum, paint) => sum + paint.rounded,
    0,
  );
  return {
    totalExact,
    paints: paintEstimates,
    thinner,
    paintRounded,
    totalRounded: paintRounded + thinner.rounded,
  };
}
