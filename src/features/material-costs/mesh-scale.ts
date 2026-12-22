/**
 * Scale math for the STL/3MF estimator.
 *
 * One linear factor drives everything: dimensions multiply by the
 * factor, surface area by its square and volume by its cube. The
 * percent field and the target-height field are two views of the same
 * factor, so they can never disagree.
 */

export function factorFromPercent(percent: number): number | undefined {
  if (!Number.isFinite(percent) || percent <= 0) return undefined;
  return percent / 100;
}

export function percentFromFactor(factor: number): number {
  return factor * 100;
}

export function factorFromTargetHeight(
  originalHeightMm: number,
  targetHeightMm: number,
): number | undefined {
  if (
    !Number.isFinite(originalHeightMm) ||
    originalHeightMm <= 0 ||
    !Number.isFinite(targetHeightMm) ||
    targetHeightMm <= 0
  ) {
    return undefined;
  }
  return targetHeightMm / originalHeightMm;
}

export function targetHeightFromFactor(
  originalHeightMm: number,
  factor: number,
): number {
  return originalHeightMm * factor;
}

/** Volume scales with the cube of the linear factor. */
export function scaledVolumeCm3(volumeCm3: number, factor: number): number {
  return volumeCm3 * factor ** 3;
}

export function scaledDimensionMm(dimensionMm: number, factor: number): number {
  return dimensionMm * factor;
}

/**
 * Friendly pre-flight size check: rejects before any byte is read, so
 * an oversized file never freezes the tab.
 */
export function meshFileSizeError(
  byteLength: number,
  maxBytes: number,
): 'too-large' | undefined {
  if (!Number.isFinite(byteLength) || byteLength < 0) return 'too-large';
  return byteLength > maxBytes ? 'too-large' : undefined;
}
