import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative paths so the site works at any URL, including /physics/ on GitHub Pages.
  base: './',
  build: { target: 'es2022', sourcemap: true },
  preview: { port: 4173, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
