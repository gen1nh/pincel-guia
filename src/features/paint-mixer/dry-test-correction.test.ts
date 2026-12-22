import { describe, expect, it } from 'vitest';
import { dryTestCorrectionIndex } from './dry-test-correction';

const paints = [
  { hex: '#7a3b2e', drops: 2 },
  { hex: '#f2e8d5', drops: 5 },
  { hex: '#1d2a44', drops: 1 },
];

describe('dryTestCorrectionIndex', () => {
  it('adds the lightest ingredient when the sample dried darker', () => {
    expect(dryTestCorrectionIndex(paints, 'darker')).toBe(1);
  });

  it('adds the darkest ingredient when the sample dried lighter', () => {
    expect(dryTestCorrectionIndex(paints, 'lighter')).toBe(2);
  });

  it('adds the coolest ingredient when the sample dried warmer', () => {
    expect(dryTestCorrectionIndex(paints, 'warmer')).toBe(2);
  });

  it('adds the warmest ingredient when the sample dried cooler', () => {
    expect(dryTestCorrectionIndex(paints, 'cooler')).toBe(0);
  });

  it('does not correct a match or a single paint', () => {
    expect(dryTestCorrectionIndex(paints, 'match')).toBeUndefined();
    expect(dryTestCorrectionIndex([paints[0]!], 'darker')).toBeUndefined();
    expect(dryTestCorrectionIndex(paints, undefined)).toBeUndefined();
  });
});
