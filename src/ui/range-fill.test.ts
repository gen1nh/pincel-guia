import { describe, expect, it } from 'vitest';
import { rangeFillPercent } from './range-fill';

describe('rangeFillPercent', () => {
  it('maps value into the track percentage', () => {
    expect(rangeFillPercent(0, 0, 1)).toBe('0%');
    expect(rangeFillPercent(0.5, 0, 1)).toBe('50%');
    expect(rangeFillPercent(1, 0, 1)).toBe('100%');
    expect(rangeFillPercent(0, -1, 1)).toBe('50%');
    expect(rangeFillPercent(30, -90, 90)).toBe('66.66666666666666%');
  });

  it('clamps and survives degenerate ranges', () => {
    expect(rangeFillPercent(2, 0, 1)).toBe('100%');
    expect(rangeFillPercent(-1, 0, 1)).toBe('0%');
    expect(rangeFillPercent(1, 1, 1)).toBe('0%');
    expect(rangeFillPercent(Number.NaN, 0, 1)).toBe('0%');
  });
});
