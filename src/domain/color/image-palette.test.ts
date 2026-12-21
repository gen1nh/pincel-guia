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

import { dominantColorDetails } from './image-palette';

it('reports share and probable role without saturation boosting', () => {
  const pixels: number[] = [];
  for (let i = 0; i < 300; i++) pixels.push(255, 0, 0, 255);
  for (let i = 0; i < 100; i++) pixels.push(0, 0, 255, 255);
  const details = dominantColorDetails(new Uint8ClampedArray(pixels), 8);
  expect(details).toHaveLength(2);
  expect(details[0]).toMatchObject({
    hex: '#ff0000',
    role: 'likely-background',
  });
  expect(details[0]?.share).toBeCloseTo(0.75);
  expect(details[1]?.share).toBeCloseTo(0.25);
  const total = details.reduce((sum, entry) => sum + entry.share, 0);
  expect(total).toBeCloseTo(1);
});

it('returns an empty palette for a fully transparent image', () => {
  expect(dominantColorDetails(new Uint8ClampedArray([10, 20, 30, 0]))).toEqual(
    [],
  );
  expect(dominantColorDetails(new Uint8ClampedArray([]))).toEqual([]);
  expect(
    dominantColorDetails(new Uint8ClampedArray([255, 0, 0, 255]), 0),
  ).toEqual([]);
});

it('keeps shares coherent when the limit cuts smaller colors', () => {
  const pixels: number[] = [];
  for (let i = 0; i < 500; i++) pixels.push(120, 120, 120, 255);
  for (let i = 0; i < 300; i++) pixels.push(200, 40, 40, 255);
  for (let i = 0; i < 200; i++) pixels.push(40, 40, 200, 255);
  const details = dominantColorDetails(new Uint8ClampedArray(pixels), 2);
  expect(details).toHaveLength(2);
  const total = details.reduce((sum, entry) => sum + entry.share, 0);
  expect(total).toBeLessThanOrEqual(1);
  expect(total).toBeGreaterThan(0.5);
  expect(details[0]?.share).toBeGreaterThan(details[1]!.share);
});
