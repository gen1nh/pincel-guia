import { describe, expect, it } from 'vitest';
import { fitProportionalDimensions } from './local-stylizer';

describe('fitProportionalDimensions', () => {
  it('preserves landscape, portrait, and panoramic aspect ratios', () => {
    const landscape = fitProportionalDimensions(1536, 1024, 768);
    expect(landscape).toEqual({ width: 768, height: 512 });

    const portrait = fitProportionalDimensions(1024, 1536, 768);
    expect(portrait).toEqual({ width: 512, height: 768 });

    const panoramic = fitProportionalDimensions(1200, 400, 768);
    expect(panoramic.width / panoramic.height).toBeCloseTo(3, 1);
  });
});
