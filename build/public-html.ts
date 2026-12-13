import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { studioHeroMedia } from '../src/app/studio-hero-media';
import { publicPages } from '../src/app/public-pages';
import { academyPublicPages } from '../src/domain/academy/public-pages';
import { DEFAULT_PUBLIC_ORIGIN } from '../src/domain/site-config';
import { celModels } from '../src/features/cel-shading/model-catalog';

const escapeHtml = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

const routeModules: Record<string, string> = {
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

const canonicalAliases: Record<string, string> = {
  '/custos-de-materiais': '/orcamento',
  '/encontrar-cores/buscar-tinta': '/encontrar-cores',
  '/academia/dicas/todos': '/academia/dicas',
  '/academia/projetos/todos': '/academia/projetos',
  '/academia/primeira-miniatura': '/academia/cursos/fundamentos',
  ...Object.fromEntries(
    Object.keys(academyPublicPages)
      .filter((path) => path.startsWith('/academia/materiais/'))
      .map((path) => [
        path,
        '/academia/cursos/materiais/' +
          path.slice('/academia/materiais/'.length),
      ]),
  ),
};

const noIndexPaths = new Set(['/buscar', '/meu-atelie']);

const cel3dPages = Object.fromEntries(
  celModels.map((model) => [
    '/cel-shading/3d/' + model.id,
    {
      title: `${model.title} · Cel Shading 3D | Pincel Guia`,
      heading: `${model.title} — Cel Shading 3D`,
      description: publicPages['/cel-shading/3d'].description,
    },
  ]),
);

function ogImageFor(path: string): string {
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

function structuredDataFor(
  path: string,
  title: string,
  description: string,
  url: string,
): string {
  if (path === '/academia') {
    return (
      '<script type="application/ld+json">' +
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'Course',
        name: title,
        description,
        url,
        inLanguage: 'pt-BR',
        isAccessibleForFree: true,
        provider: {
          '@type': 'Organization',
          name: 'Pincel Guia',
          sameAs: DEFAULT_PUBLIC_ORIGIN,
        },
      }) +
      '</script>'
    );
  }
  if (
    [
      '/misturar-tintas',
      '/encontrar-cores',
      '/estilos-ia',
      '/cel-shading',
      '/orcamento',
    ].includes(path)
  ) {
    return (
      '<script type="application/ld+json">' +
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: title,
        description,
        url,
        applicationCategory: 'DesignApplication',
        operatingSystem: 'Web',
        inLanguage: 'pt-BR',
        isAccessibleForFree: true,
      }) +
      '</script>'
    );
  }
  return '';
}

export function publicHtml(): Plugin {
  const host =
    process.env.VERCEL_ENV === 'production' &&
    process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const preview = process.env.VERCEL_ENV === 'preview';
  const configuredUrl =
    process.env.SITE_URL || (host ? 'https://' + host : undefined);
  const origin = configuredUrl
    ? new URL(configuredUrl).origin
    : preview
      ? undefined
      : DEFAULT_PUBLIC_ORIGIN;

  return {
    name: 'pincel-public-html',
    apply: 'build',
    writeBundle(output, bundle) {
      const directory = resolve(output.dir ?? 'dist');
      const entry = readFileSync(resolve(directory, 'index.html'), 'utf8');
      const pages = Object.entries({
        ...publicPages,
        ...academyPublicPages,
        ...cel3dPages,
      });
      const links = Object.entries(publicPages)
        .filter(([path]) => !Object.hasOwn(canonicalAliases, path))
        .map(
          ([path, page]) =>
            '<li><a href="' +
            path +
            '">' +
            escapeHtml(page.heading) +
            '</a></li>',
        )
        .join('');
      for (const [path, page] of pages) {
        const canonicalPath = canonicalAliases[path] ?? path;
        const isNoIndex =
          preview ||
          Object.hasOwn(canonicalAliases, path) ||
          noIndexPaths.has(path);
        const title = escapeHtml(page.title);
        const description = escapeHtml(page.description);
        const url = origin ? escapeHtml(origin + canonicalPath) : undefined;
        const imageAsset = ogImageFor(canonicalPath);
        const imageUrl = origin
          ? escapeHtml(origin + imageAsset)
          : imageAsset;
        const metadata = [
          '<meta name="description" content="' + description + '">',
          '<meta property="og:site_name" content="Pincel Guia">',
          '<meta property="og:title" content="' + title + '">',
          '<meta property="og:description" content="' + description + '">',
          '<meta property="og:type" content="website">',
          '<meta property="og:locale" content="pt_BR">',
          '<meta property="og:image" content="' + imageUrl + '">',
          '<meta name="twitter:card" content="summary_large_image">',
          ...(url
            ? [
                '<link rel="canonical" href="' + url + '">',
                '<meta property="og:url" content="' + url + '">',
              ]
            : []),
          ...(isNoIndex
            ? [
                `<meta name="robots" content="${preview ? 'noindex' : 'noindex, follow'}">`,
              ]
            : []),
        ];
        const content =
          '<main><h1>' +
          escapeHtml(page.heading) +
          '</h1><p>' +
          description +
          '</p><nav aria-label="Páginas do Pincel Guia"><ul>' +
          links +
          '</ul></nav></main>';
        const route = path.startsWith('/academia/')
          ? '/academia'
          : path.startsWith('/encontrar-cores/')
            ? '/encontrar-cores'
            : path.startsWith('/cel-shading/')
              ? '/cel-shading'
              : path;
        const module = routeModules[route];
        const chunks = Object.values(bundle);
        const matchesModule = (id: string | null) =>
          id?.replaceAll('\\', '/').endsWith(module ?? '');
        const chunk = module
          ? (chunks.find(
              (asset) =>
                asset.type === 'chunk' && matchesModule(asset.facadeModuleId),
            ) ??
            chunks.find(
              (asset) =>
                asset.type === 'chunk' &&
                !asset.isEntry &&
                asset.moduleIds.some(matchesModule),
            ))
          : undefined;
        const preload =
          chunk && chunk.type === 'chunk'
            ? '<link rel="modulepreload" crossorigin href="/' +
              escapeHtml(chunk.fileName) +
              '">'
            : '';
        const stylePreload =
          chunk?.type === 'chunk'
            ? [...(chunk.viteMetadata?.importedCss ?? [])]
                .map(
                  (file) =>
                    '<link rel="preload" as="style" crossorigin href="/' +
                    escapeHtml(file) +
                    '">',
                )
                .join('')
            : '';
        const imagePreload =
          path === '/'
            ? `<link rel="preload" as="image" imagesrcset="${escapeHtml(studioHeroMedia.srcSet)}" imagesizes="${escapeHtml(studioHeroMedia.sizes)}" fetchpriority="high">`
            : path === '/academia'
              ? '<link rel="preload" as="image" href="/artwork/academia/cursos.webp" fetchpriority="high">'
              : '';
        const extraLd =
          path !== '/' && url
            ? structuredDataFor(
                canonicalPath,
                page.title,
                page.description,
                url,
              )
            : '';
        const html = entry
          .replace(
            '</head>',
            preload + stylePreload + imagePreload + '\n  </head>',
          )
          .replace(
            /<link rel="preconnect" href="https:\/\/i\.ytimg\.com" crossorigin\s*\/>/,
            route === '/' || route === '/academia'
              ? '<link rel="preconnect" href="https://i.ytimg.com" crossorigin>'
              : '',
          )
          .replace(
            /<!-- pincel:seo -->[\s\S]*?<!-- \/pincel:seo -->/,
            '<title>' + title + '</title>\n    ' + metadata.join('\n    '),
          )
          .replace(
            /<!-- pincel:ld -->[\s\S]*?<!-- \/pincel:ld -->/,
            (match) => (path === '/' ? match : extraLd),
          )
          .replace(
            '<div id="root"></div>',
            '<div id="root">' + content + '</div>',
          );
        const file = resolve(
          directory,
          path === '/' ? 'index.html' : path.slice(1) + '.html',
        );
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, html);
      }
      writeFileSync(
        resolve(directory, '404.html'),
        entry
          .replace(
            /<!-- pincel:seo -->[\s\S]*?<!-- \/pincel:seo -->/,
            '<title>Página indisponível | Pincel Guia</title><meta name="robots" content="noindex">',
          )
          .replace(/<!-- pincel:ld -->[\s\S]*?<!-- \/pincel:ld -->/, '')
          .replace(
            '<div id="root"></div>',
            '<div id="root"><main><h1>Página indisponível</h1><a href="/">Voltar ao início</a></main></div>',
          ),
      );
      writeFileSync(
        resolve(directory, 'robots.txt'),
        preview
          ? 'User-agent: *\nDisallow: /\n'
          : 'User-agent: *\nAllow: /\n' +
              (origin ? 'Sitemap: ' + origin + '/sitemap.xml\n' : ''),
      );
      if (origin && !preview) {
        const lastmod = new Date().toISOString().slice(0, 10);
        const urls = pages
          .filter(
            ([path]) =>
              !Object.hasOwn(canonicalAliases, path) && !noIndexPaths.has(path),
          )
          .map(
            ([path]) =>
              '<url><loc>' +
              escapeHtml(origin + path) +
              '</loc><lastmod>' +
              lastmod +
              '</lastmod></url>',
          )
          .join('\n');
        writeFileSync(
          resolve(directory, 'sitemap.xml'),
          '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            urls +
            '\n</urlset>\n',
        );
      }
    },
  };
}
