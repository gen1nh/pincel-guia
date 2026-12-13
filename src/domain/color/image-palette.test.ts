import { expect, it } from 'vitest';
import { dominantColors } from './image-palette';

it('ranks opaque colors and ignores transparent pixels', () => {
  expect(
    dominantColors(
      new Uint8ClampedArray([
        255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 255, 255, 0, 255, 0, 0,
      ]),
    ),
  ).toEqual(['#ff0000', '#0000ff']);
});

it('handles transparent images', () => {
  expect(dominantColors(new Uint8ClampedArray([0, 0, 0, 0]))).toEqual([]);
});

it('surfaces vivid subject colors alongside large uniform backgrounds', () => {
  const pixels: number[] = [];
  for (let i = 0; i < 400; i++) pixels.push(110, 120, 102, 255);
  for (let i = 0; i < 380; i++) pixels.push(118, 126, 108, 255);
  for (let i = 0; i < 90; i++) pixels.push(230, 130, 100, 255);
  for (let i = 0; i < 80; i++) pixels.push(32, 50, 92, 255);
  const colors = dominantColors(new Uint8ClampedArray(pixels), 4);
  expect(colors).toContain('#e68264');
  expect(colors).toContain('#20325c');
});
