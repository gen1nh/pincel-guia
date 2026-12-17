import type { Region, RegionPalettes } from './model-catalog';

export type { Region, RegionPalettes };

export const regions = [
  { id: 'hair', label: 'Cabelo', original: '#414141' },
  { id: 'body', label: 'Pele', original: '#fae6be' },
  { id: 'clothes', label: 'Roupa', original: '#232d4b' },
] as const;
