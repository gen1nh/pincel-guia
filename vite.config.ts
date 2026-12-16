import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { publicHtml } from './build/public-html';

function catalogAsset(): Plugin {
  const read = (file: string) =>
    JSON.parse(
      readFileSync(
        new URL('./public/catalog/' + file, import.meta.url),
        'utf8',
      ),
    );
  const bundle = () =>
    JSON.stringify(
      (read('index.json') as string[]).map((brand) => read(brand + '.json')),
    );
  return {
    name: 'catalog-asset',
    configureServer(server) {
      let source: string | undefined;
      server.watcher.on('change', (file) => {
        if (file.replaceAll('\\', '/').includes('/public/catalog/'))
          source = undefined;
      });
      server.middlewares.use('/catalog.json', (_request, response) => {
        source ??= bundle();
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(source);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'catalog.json',
        source: bundle(),
      });
    },
  };
}

function ptLocaleAsset(): Plugin {
  const read = () =>
    readFileSync(
      new URL('./src/domain/locales/pt.json', import.meta.url),
      'utf8',
    );
  return {
    name: 'pt-locale-asset',
    configureServer(server) {
      let source: string | undefined;
      server.watcher.on('change', (file) => {
        if (file.replaceAll('\\', '/').endsWith('/src/domain/locales/pt.json')) {
          source = undefined;
        }
      });
      server.middlewares.use('/locales/pt.json', (_request, response) => {
        source ??= read();
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.end(source);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'locales/pt.json',
        source: read(),
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    catalogAsset(),
    ptLocaleAsset(),
    publicHtml(),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replaceAll('\\', '/');
          if (
            normalized.includes('node_modules/react/') ||
            normalized.includes('node_modules/react-dom/') ||
            normalized.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (
            normalized.includes('node_modules/motion/') ||
            normalized.includes('node_modules/framer-motion/')
          ) {
            return 'vendor-motion';
          }
          if (normalized.includes('node_modules/spectral.js/')) {
            return 'vendor-color';
          }
        },
      },
    },
  },
  optimizeDeps: {
    include: [
      'dexie',
      'embla-carousel-react',
      'fuse.js/basic',
      'pdf-lib',
      'react-image-crop',
      'spectral.js',
      'tesseract.js',
      'three',
      'three/addons/controls/OrbitControls.js',
      'three/addons/loaders/GLTFLoader.js',
      'three/addons/utils/BufferGeometryUtils.js',
      'three/examples/jsm/exporters/GLTFExporter.js',
      'three/examples/jsm/libs/fflate.module.js',
      'three/examples/jsm/loaders/STLLoader.js',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
      '@pixiv/three-vrm',
    ],
  },
});
