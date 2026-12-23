import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  resolve: { dedupe: ['three'] },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  optimizeDeps: { exclude: ['furnicrazy-core'] },
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2024', rolldownOptions: { input: { index: 'index.html', workshop: 'workshop.html', editor: 'editor.html' } } },
  test: { include: ['test/**/*.test.ts'] },
});
