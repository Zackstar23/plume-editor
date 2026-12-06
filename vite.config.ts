import { defineConfig } from 'vitest/config';

// One build serves the Mac app (Tauri loads dist/) and the browser demo (GitHub Pages at /plume-editor/app/),
// so asset paths are relative.
export default defineConfig({
  base: './',
  clearScreen: false,
  server: { port: 5173, strictPort: true },
  build: {
    target: 'safari15',
    outDir: 'dist',
    chunkSizeWarningLimit: 6000,   // Monaco is one big chunk by design
  },
  worker: { format: 'es' },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts'],
  },
});
