// Preview de produção para E2E/Lighthouse local: serve dist/ aplicando
// headers, redirects, rewrites e cleanUrls declarados no vercel.json —
// o `vite preview` ignora tudo isso, então CSP/cache nunca eram exercitados.
// Limite: é uma reimplementação mínima das regras usadas neste repo
// (padrões /(.*), /prefixo/:nome* e grupos (a|b)); a Vercel continua sendo
// a fonte final em produção.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = fileURLToPath(new URL('../dist/', import.meta.url));
/** @type {{cleanUrls?: boolean, redirects?: {source:string,destination:string,permanent?:boolean}[], rewrites?: {source:string,destination:string}[], headers?: {source:string,headers:{key:string,value:string}[]}[]}} */
const config = JSON.parse(
  await readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
);
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || '127.0.0.1';

/** @type {Record<string, string>} */
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
  '.stl': 'model/stl',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ico': 'image/x-icon',
};

/** @param {string} source */
function sourceToRegExp(source) {
  const pattern = source
    .replaceAll('(.*)', '\u0001')
    .replace(/:([A-Za-z]+)\*/g, '\u0002')
    .replace(/:([A-Za-z]+)/g, '\u0003')
    .replace(/\(([^)]*)\)/g, '\u0004$1\u0005')
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replaceAll('\u0004', '(')
    .replaceAll('\u0005', ')')
    .replaceAll('\u0001', '(.*)')
    .replaceAll('\u0002', '.*')
    .replaceAll('\u0003', '([^/]+)');
  return new RegExp(`^${pattern}$`);
}

const redirects = (config.redirects ?? []).map((rule) => ({
  ...rule,
  regex: sourceToRegExp(rule.source),
}));
const rewrites = (config.rewrites ?? []).map((rule) => ({
  ...rule,
  regex: sourceToRegExp(rule.source),
}));
const headerRules = (config.headers ?? []).map((rule) => ({
  ...rule,
  regex: sourceToRegExp(rule.source),
}));

/** @param {string} pathname */
async function existingFile(pathname) {
  const candidates = config.cleanUrls
    ? [pathname, `${pathname}.html`, join(pathname, 'index.html')]
    : [pathname, join(pathname, 'index.html')];
  for (const candidate of candidates) {
    const file = normalize(join(root, candidate));
    if (!file.startsWith(root)) return undefined;
    try {
      if ((await stat(file)).isFile()) return file;
    } catch {
      // tenta o próximo candidato
    }
  }
  return undefined;
}

/** @type {Map<string, Buffer>} */
const gzipCache = new Map();

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', `http://${host}:${port}`);
    const pathname = decodeURIComponent(url.pathname);

    for (const rule of redirects) {
      if (rule.regex.test(pathname)) {
        response.writeHead(rule.permanent ? 308 : 307, {
          Location: rule.destination + url.search,
        });
        response.end();
        return;
      }
    }

    let servedPath = pathname;
    for (const rule of rewrites) {
      const match = pathname.match(rule.regex);
      if (match) {
        servedPath = rule.destination.replace(/:([A-Za-z]+)/g, (_, name) =>
          name === 'lesson' ? (match[1] ?? '') : '',
        );
        break;
      }
    }

    let file = await existingFile(servedPath);
    if (!file && !extname(servedPath)) {
      // Fallback SPA, como o preview: rotas do app vivem no index.
      file = join(root, 'index.html');
    }
    if (!file) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }

    /** @type {Record<string, string>} */
    const headers = {
      'Content-Type': mime[extname(file)] ?? 'application/octet-stream',
    };
    for (const rule of headerRules) {
      if (rule.regex.test(pathname)) {
        for (const header of rule.headers) headers[header.key] = header.value;
      }
    }
    const body = await readFile(file);
    // A Vercel comprime texto (gzip/br); sem isso o Lighthouse local mede
    // transferência sem compressão e reprova performance que em produção
    // passa. Comprime uma vez por arquivo e guarda em memória.
    const compressible = /^(text\/|application\/(javascript|json|xml|webmanifest)|image\/svg)/.test(
      headers['Content-Type'] ?? '',
    );
    const acceptsGzip = /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
    if (compressible && acceptsGzip && body.length > 1024) {
      let compressed = gzipCache.get(file);
      if (!compressed) {
        compressed = gzipSync(body, { level: 9 });
        gzipCache.set(file, compressed);
      }
      headers['Content-Encoding'] = 'gzip';
      headers['Vary'] = 'Accept-Encoding';
      response.writeHead(200, headers);
      response.end(request.method === 'HEAD' ? undefined : compressed);
      return;
    }
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch (error) {
    response.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(String(error));
  }
});

server.listen(port, host, () => {
  console.log(`preview-vercel em http://${host}:${port} (dist/ + vercel.json)`);
});
