import { describe, expect, it } from 'vitest';
import {
  appearanceOverPrimer,
  defaultPrimer,
  isPrimerSetup,
  primerCoveragePerLayer,
} from './primer';
import { colorDistance } from './match';

describe('primer coverage', () => {
  it('keeps the legacy setup valid and defaults coverage by opacity', () => {
    expect(isPrimerSetup(defaultPrimer)).toBe(true);
    expect(primerCoveragePerLayer(defaultPrimer)).toBe(0.65);
    expect(primerCoveragePerLayer(defaultPrimer, 'opaque')).toBe(0.65);
    expect(primerCoveragePerLayer(defaultPrimer, 'semi-transparent')).toBe(0.4);
    expect(primerCoveragePerLayer(defaultPrimer, 'transparent')).toBe(0.22);
  });

  it('honors configured coverage over defaults', () => {
    const setup = { ...defaultPrimer, coveragePerLayer: 0.9 };
    expect(isPrimerSetup(setup)).toBe(true);
    expect(primerCoveragePerLayer(setup, 'transparent')).toBe(0.9);
    expect(isPrimerSetup({ ...defaultPrimer, coveragePerLayer: 1.5 })).toBe(
      false,
    );
    expect(
      isPrimerSetup({ ...defaultPrimer, opacity: 'semi-transparent' }),
    ).toBe(true);
    expect(isPrimerSetup({ ...defaultPrimer, opacity: 'shiny' })).toBe(false);
  });

  it('blends appearance over primer by coverage and layers', () => {
    expect(
      appearanceOverPrimer('#c02830', {
        ...defaultPrimer,
        coveragePerLayer: 1,
      }),
    ).toBe('#c02830');
    expect(
      appearanceOverPrimer('#c02830', {
        ...defaultPrimer,
        coveragePerLayer: 0,
      }),
    ).toBe('#ffffff');
    const opaque = appearanceOverPrimer('#c02830', defaultPrimer, 'opaque');
    const sheer = appearanceOverPrimer('#c02830', defaultPrimer, 'transparent');
    // A transparent paint stays closer to the white primer.
    expect(colorDistance(sheer, '#ffffff')).toBeLessThan(
      colorDistance(opaque, '#ffffff'),
    );
    const twoLayers = appearanceOverPrimer(
      '#c02830',
      { ...defaultPrimer, layers: 2 },
      'transparent',
    );
    expect(colorDistance(twoLayers, '#c02830')).toBeLessThan(
      colorDistance(sheer, '#c02830'),
    );
  });
});
