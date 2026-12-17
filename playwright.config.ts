import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // Flake de CPU (raycast 3D em swiftshader) não vira vermelho no CI;
  // local continua 0 para o erro aparecer de primeira.
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: 'http://localhost:4173',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: {
    // Build de produção servido com headers/redirects/rewrites do
    // vercel.json (build/preview-vercel.mjs); exige `npm run build` antes.
    command: 'node build/preview-vercel.mjs',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
  },
});
