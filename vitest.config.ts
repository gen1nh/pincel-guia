import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'cloudflare/ai-style-worker/**/*.test.ts'],
  },
});
