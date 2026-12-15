import * as path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    silent: true,
    environment: 'jsdom',
    pool: 'vmThreads',
    setupFiles: ['src/vitest-setup.ts'],
    globals: true,
    testTimeout: 10000,
  },
  resolve: {
    alias: {
      '@back': path.resolve(import.meta.dirname, './src/back'),
      '@shared': path.resolve(import.meta.dirname, './src/shared'),
      '@renderer': path.resolve(import.meta.dirname, './src/renderer'),
      '@test': path.resolve(import.meta.dirname, './src/test'),
    },
  },
});
