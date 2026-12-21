import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { academyPublicPages } from '../domain/academy/public-pages';
import { publicPages } from './public-pages';
import {
  buscarTintaPath,
  buildCanonicalAliases,
  canonicalAliases,
  canonicalPathFor,
  cel3dPath,
  celModelIds,
  colorSubRoutes,
  findColorsPath,
  noIndexPaths,
  normalizeColorTarget,
  parentRouteFor,
  readColorTarget,
  routeModules,
  studioPages,
} from './route-inventory';

type VercelConfig = {
  redirects: { source: string; destination: string; permanent?: boolean }[];
  rewrites: { source: string; destination: string }[];
};

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8')) as VercelConfig;
const academyPaths = Object.keys(academyPublicPages);
const publicPaths = Object.keys(publicPages);
const allPagePaths = new Set([
  ...publicPaths,
  ...academyPaths,
  ...celModelIds.map(cel3dPath),
]);

describe('route inventory × vercel.json', () => {
  it('every canonical alias is a permanent redirect and vice versa', () => {
    const redirects = Object.fromEntries(
      vercel.redirects.map((entry) => [entry.source, entry.destination]),
    );
    expect(redirects).toEqual(canonicalAliases);
    expect(vercel.redirects.every((entry) => entry.permanent)).toBe(true);
  });

  it('cel 3D rewrite lists exactly the catalog model ids', () => {
    const rewrite = vercel.rewrites.find((entry) =>
      entry.source.startsWith('/cel-shading/3d/'),
    );
    expect(rewrite?.destination).toBe('/cel-shading/3d.html');
    const listed = rewrite!.source
      .replace('/cel-shading/3d/(', '')
      .replace(')', '')
      .split('|')
      .sort();
    expect(listed).toEqual([...celModelIds].sort());
  });

  it('materiais rewrite matches the legacy alias prefix', () => {
    const rewrite = vercel.rewrites.find((entry) =>
      entry.source.startsWith('/academia/materiais/'),
    );
    expect(rewrite).toEqual({
      source: '/academia/materiais/:lesson',
      destination: '/academia/cursos/materiais/:lesson.html',
    });
    expect(vercel.rewrites).toHaveLength(2);
  });
});

describe('route inventory internal consistency', () => {
  it('canonical targets are real pages', () => {
    for (const target of Object.values(buildCanonicalAliases(academyPaths))) {
      expect(allPagePaths.has(target), target).toBe(true);
    }
    expect(canonicalPathFor('/academia/materiais/primer')).toBe(
      '/academia/cursos/materiais/primer',
    );
    expect(canonicalPathFor('/orcamento')).toBe('/orcamento');
  });

  it('every public page is reachable from the inventory', () => {
    const segments = new Set<string>(Object.values(studioPages));
    for (const path of publicPaths) {
      const reachable =
        path === '/' ||
        segments.has(path.slice(1)) ||
        colorSubRoutes.some((sub) => path === '/encontrar-cores/' + sub) ||
        path === '/cel-shading/3d' ||
        path.startsWith('/academia/') ||
        path in canonicalAliases;
      expect(reachable, path).toBe(true);
    }
  });

  it('color sub-routes are canonical, never redirected to inventory', () => {
    for (const sub of colorSubRoutes) {
      const path = '/encontrar-cores/' + sub;
      expect(canonicalAliases[path], path).toBeUndefined();
      expect(canonicalPathFor(path), path).toBe(path);
      expect(allPagePaths.has(path), path).toBe(true);
      expect(
        vercel.redirects.some((entry) => entry.source === path),
        path,
      ).toBe(false);
    }
    expect(noIndexPaths.has('/encontrar-cores')).toBe(false);
    expect(noIndexPaths.has('/encontrar-cores/buscar-tinta')).toBe(false);
    expect(noIndexPaths.has('/encontrar-cores/marcas')).toBe(false);
    expect(noIndexPaths.has('/encontrar-cores/minhas-tintas')).toBe(true);
  });

  it('color target survives in ?cor=rrggbb and rejects invalid values', () => {
    expect(buscarTintaPath('#D46B26')).toBe(
      '/encontrar-cores/buscar-tinta?cor=d46b26',
    );
    expect(findColorsPath('7295da')).toBe('/encontrar-cores?cor=7295da');
    expect(buscarTintaPath()).toBe('/encontrar-cores/buscar-tinta');
    expect(buscarTintaPath('vermelho')).toBe('/encontrar-cores/buscar-tinta');
    expect(readColorTarget('?cor=D46B26')).toBe('d46b26');
    expect(readColorTarget('?cor=%23d46b26')).toBe('d46b26');
    expect(readColorTarget('?cor=xyz')).toBeUndefined();
    expect(readColorTarget('')).toBeUndefined();
    expect(normalizeColorTarget('#abc')).toBeUndefined();
  });

  it('route modules and noindex paths point at real pages', () => {
    for (const route of Object.keys(routeModules)) {
      expect(allPagePaths.has(route), route).toBe(true);
    }
    for (const path of noIndexPaths) {
      expect(allPagePaths.has(path), path).toBe(true);
    }
    for (const path of allPagePaths) {
      const parent = parentRouteFor(canonicalPathFor(path));
      if (path !== '/404') {
        expect(
          parent in routeModules || parent.startsWith('/academia'),
          path,
        ).toBe(true);
      }
    }
  });
});
