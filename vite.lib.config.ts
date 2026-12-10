import { defineConfig } from 'vite';

/** Builds the physics alone, as one ready-to-use ES module, for use in other projects. */
export default defineConfig({
  build: {
    target: 'es2022',
    outDir: 'dist-lib',
    emptyOutDir: true,
    sourcemap: false,
    lib: { entry: 'src/lib.ts', formats: ['es'], fileName: () => 'physics-workshop.mjs' },
  },
});
