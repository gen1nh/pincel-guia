import { celModels } from '../features/cel-shading/model-catalog';

/**
 * Single inventory of routes, aliases and 3D model paths.
 *
 * Consumed by the app (`app.tsx` routing + metadata), the build
 * (`build/public-html.ts` static pages, sitemap, preloads) and checked
 * against `vercel.json` by `route-inventory.test.ts`, so the three can no
 * longer drift apart (that drift is how the `marble-bust` rewrite shipped
 * a soft-404). Page copy itself stays in `public-pages.ts` and
 * `domain/academy/public-pages.ts`; this module owns the paths.
 */

/** Top-level studio pages: page id -> URL segment ('' is the home page). */
export const studioPages = {
  home: '',
  laboratory: 'laboratorio',
  academy: 'academia',
  lab: 'misturar-tintas',
  colors: 'encontrar-cores',
  ai: 'estilos-ia',
  cel: 'cel-shading',
  atelier: 'meu-atelie',
  costs: 'orcamento',
  search: 'buscar',
  'not-found': '404',
} as const;

export type StudioPageId = keyof typeof studioPages;

/**
 * Sub-routes of `/encontrar-cores` rendered by the color tools page.
 * Each one is canonical for its own task and must never redirect to the
 * inventory: the bare route opens the reference first, `buscar-tinta`
 * is the color/HEX search, `marcas` the per-brand catalog and
 * `minhas-tintas` the optional local inventory.
 */
export const colorSubRoutes: readonly string[] = [
  'buscar-tinta',
  'marcas',
  'minhas-tintas',
  'extrair-imagem',
  'corrigir-mistura',
];

/** Query parameter that carries the target color (`?cor=rrggbb`). */
export const colorTargetParam = 'cor';

/** Normalize a hex color to `rrggbb`, or undefined when invalid. */
export function normalizeColorTarget(
  value: string | null | undefined,
): string | undefined {
  if (!value) return undefined;
  const clean = value.trim().replace(/^#/, '').toLowerCase();
  return /^[0-9a-f]{6}$/.test(clean) ? clean : undefined;
}

/** Read the target color from a query string (`?cor=rrggbb`). */
export function readColorTarget(search: string): string | undefined {
  try {
    return normalizeColorTarget(
      new URLSearchParams(search).get(colorTargetParam),
    );
  } catch {
    return undefined;
  }
}

function withColorTarget(path: string, hex?: string): string {
  const target = normalizeColorTarget(hex);
  return target ? `${path}?${colorTargetParam}=${target}` : path;
}

/** Reference-first entry of Find colors, optionally with a target. */
export function findColorsPath(hex?: string): string {
  return withColorTarget('/encontrar-cores', hex);
}

/** Canonical color/HEX search route, optionally with a target. */
export function buscarTintaPath(hex?: string): string {
  return withColorTarget('/encontrar-cores/buscar-tinta', hex);
}

/** 3D model ids with a public `/cel-shading/3d/<id>` route. */
export const celModelIds: readonly string[] = celModels.map(
  (model) => model.id,
);

export const cel3dPath = (modelId: string) => '/cel-shading/3d/' + modelId;

/**
 * Legacy paths that permanently redirect to their canonical page.
 * Mirrored as 301 redirects in `vercel.json` (checked by test) and used
 * for canonical metadata in the app and the build.
 */
export const canonicalAliases: Readonly<Record<string, string>> = {
  '/custos-de-materiais': '/orcamento',
  '/academia/dicas/todos': '/academia/dicas',
  '/academia/projetos/todos': '/academia/projetos',
  '/academia/primeira-miniatura': '/academia/cursos/fundamentos',
  // Biblioteca/Treinos left the product in the closed Figma file: PDFs
  // live as "Manuais em PDF" inside Dicas práticas and practice lives in
  // Projetos por estilo, so old links land on the absorbing screen.
  '/academia/biblioteca': '/academia/dicas',
  '/academia/treinos': '/academia/projetos',
};

/**
 * Academy material lessons also answer under the legacy
 * `/academia/materiais/<lesson>` prefix (a rewrite in `vercel.json`);
 * their canonical home is `/academia/cursos/materiais/<lesson>`.
 */
export const academyMateriaisLegacyPrefix = '/academia/materiais/';
export const academyMateriaisCanonicalPrefix = '/academia/cursos/materiais/';

/** Canonical path for any known alias, or the path itself. */
export function canonicalPathFor(path: string): string {
  const alias = canonicalAliases[path];
  if (alias) return alias;
  if (path.startsWith(academyMateriaisLegacyPrefix)) {
    return (
      academyMateriaisCanonicalPrefix +
      path.slice(academyMateriaisLegacyPrefix.length)
    );
  }
  return path;
}

/**
 * Every alias path the build emits a static page for: the static aliases
 * plus one legacy materiais path per academy material lesson.
 */
export function buildCanonicalAliases(
  academyPaths: readonly string[],
): Record<string, string> {
  return {
    ...canonicalAliases,
    ...Object.fromEntries(
      academyPaths
        .filter((path) => path.startsWith(academyMateriaisLegacyPrefix))
        .map((path) => [path, canonicalPathFor(path)]),
    ),
  };
}

/** Public paths that must stay out of search indexes. */
export const noIndexPaths: ReadonlySet<string> = new Set([
  '/buscar',
  '/meu-atelie',
  // Personal local inventory: reachable by direct link, never indexed.
  '/encontrar-cores/minhas-tintas',
]);

/**
 * Route -> entry module, for build-time chunk/style preloads.
 * Keys are top-level routes; nested pages preload their parent route.
 */
export const routeModules: Readonly<Record<string, string>> = {
  '/': '/src/app/studio-home.tsx',
  '/laboratorio': '/src/app/studio-shortcuts.tsx',
  '/academia': '/src/features/academy/academy.tsx',
  '/buscar': '/src/features/academy/academy-search.tsx',
  '/misturar-tintas': '/src/features/paint-mixer/mixer.tsx',
  '/meu-atelie': '/src/features/paint-mixer/recipe-library.tsx',
  '/encontrar-cores': '/src/features/color-tools/color-tools.tsx',
  '/estilos-ia': '/src/features/ai-styles/ai-styles.tsx',
  '/cel-shading': '/src/features/cel-shading/cel-shading.tsx',
  '/orcamento': '/src/features/material-costs/material-costs.tsx',
};

/** Parent route whose chunk serves a (possibly nested) public path. */
export function parentRouteFor(path: string): string {
  if (path.startsWith('/academia/')) return '/academia';
  if (path.startsWith('/encontrar-cores/')) return '/encontrar-cores';
  if (path.startsWith('/cel-shading/')) return '/cel-shading';
  return path;
}

/** Social-card image for a canonical path (app metadata + build agree). */
export function ogImageForPath(path: string): string {
  if (path === '/academia/trilha') return '/artwork/academia/trilhas/cel.webp';
  if (path.startsWith('/academia/projetos'))
    return '/artwork/academia/projetos.webp';
  if (path.startsWith('/academia/dicas')) return '/artwork/academia/dicas.webp';
  if (path.startsWith('/academia/bancada'))
    return '/artwork/academia/etapas.webp';
  if (path.startsWith('/academia')) return '/artwork/academia/cursos.webp';
  if (path === '/misturar-tintas') return '/artwork/laboratorio/mistura.webp';
  if (path.startsWith('/encontrar-cores'))
    return '/artwork/laboratorio/cores.webp';
  if (path === '/estilos-ia') return '/artwork/laboratorio/estilos-ia.webp';
  if (path.startsWith('/cel-shading'))
    return '/artwork/laboratorio/cel-shading.webp';
  if (path === '/meu-atelie') return '/artwork/laboratorio/atelie.webp';
  if (path === '/orcamento' || path === '/custos-de-materiais')
    return '/artwork/laboratorio/orcamento.webp';
  return '/artwork/og-share.png';
}
