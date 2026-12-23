import { defaultClientConditions } from 'vite';
import { defineConfig } from 'vitest/config';

const conditions = ['source', ...defaultClientConditions];
export default defineConfig({
  base: './',
  resolve: { conditions, dedupe: ['three'] },
  ssr: { resolve: { conditions } },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  optimizeDeps: { exclude: ['furnicrazy-core'] },
  server: { fs: { allow: ['..'] } },
  build: { target: 'es2024', rolldownOptions: { input: { index: 'index.html', workshop: 'workshop.html' } } },
  test: { include: ['test/**/*.test.ts'] },
});
