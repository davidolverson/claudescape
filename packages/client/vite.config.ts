import { defineConfig } from 'vite';

export default defineConfig({
  optimizeDeps: {
    // Linked workspace package is served as source so core TS edits hot-reload.
    exclude: ['@claudescape/core'],
  },
  build: {
    target: 'es2022',
  },
});
