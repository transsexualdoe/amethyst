import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { nodeOnAndroid } from './vite.android.config';

const root = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      '@shared': resolve(root, 'src/shared'),
      '@': resolve(root, 'src/renderer/src'),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['tests/unit/{shared,main,scripts}/**/*.test.ts'],
        },
      },
      {
        extends: true,
        resolve: { alias: nodeOnAndroid },
        define: { 'process.platform': '"android"' },
        test: {
          name: 'android',
          environment: 'node',
          include: ['tests/unit/android/**/*.test.{ts,tsx}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'renderer',
          environment: 'happy-dom',
          include: ['tests/unit/renderer/**/*.test.{ts,tsx}'],
        },
      },
    ],
  },
});
