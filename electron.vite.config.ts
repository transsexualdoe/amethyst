import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'electron-vite';
import { contentSecurityPolicy } from './src/shared/csp';

const root = import.meta.dirname;
const shared = { '@shared': resolve(root, 'src/shared') };

export default defineConfig({
  main: {
    resolve: { alias: shared },
    build: {
      rolldownOptions: { input: resolve(root, 'src/main/index.ts') },
    },
  },
  preload: {
    resolve: { alias: shared },
    build: {
      // Sandboxed preloads cannot load node_modules, so everything is bundled.
      externalizeDeps: false,
      rolldownOptions: {
        input: resolve(root, 'src/preload/index.ts'),
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    root: resolve(root, 'src/renderer'),
    resolve: { alias: { ...shared, '@': resolve(root, 'src/renderer/src') } },
    plugins: [react(), tailwindcss()],
    server: {
      // Apple's sign-in is remembered per origin, so the port must not drift.
      port: 5173,
      strictPort: true,
      headers: { 'Content-Security-Policy': contentSecurityPolicy({ dev: true }) },
    },
    build: {
      // The phone bundle also needs to run outside Electron, including in Safari.
      target: 'es2022',
      minify: true,
      rolldownOptions: {
        input: {
          index: resolve(root, 'src/renderer/index.html'),
          phone: resolve(root, 'src/renderer/phone.html'),
        },
      },
    },
  },
});
