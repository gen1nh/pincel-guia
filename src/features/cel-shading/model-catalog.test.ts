import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { celModels } from './model-catalog';

describe('cel 3D model routes', () => {
  it('vercel.json rewrite lists exactly the catalog model ids', () => {
    // The rewrite used to say "marble-bust" while the model id is "marble",
    // so /cel-shading/3d/marble fell through as a soft-404 in production.
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
      rewrites: { source: string; destination: string }[];
    };
    const rewrite = vercel.rewrites.find((entry) =>
      entry.source.startsWith('/cel-shading/3d/'),
    );
    expect(rewrite).toBeDefined();
    const listed = rewrite!.source
      .replace('/cel-shading/3d/(', '')
      .replace(')', '')
      .split('|')
      .sort();
    expect(listed).toEqual(celModels.map((model) => model.id).sort());
  });
});
