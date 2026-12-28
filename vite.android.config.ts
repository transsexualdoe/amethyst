import { resolve } from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { type Alias, defineConfig } from 'vite';
import { androidContentSecurityPolicy } from './src/shared/csp';

const root = import.meta.dirname;
const own = (path: string) => resolve(root, 'src/android', path);

/**
 * On a phone there is no Node.js. The code that looks after the music files
 * runs in the page there, and asks the Android app for what Node.js does.
 */
export const nodeOnAndroid: Alias[] = [
  { find: /^node:fs\/promises$/, replacement: own('node/fs-promises.ts') },
  { find: /^node:path$/, replacement: own('node/path.ts') },
  { find: /^node:crypto$/, replacement: own('node/crypto.ts') },
  { find: /^node:timers\/promises$/, replacement: own('node/timers-promises.ts') },
  { find: /^music-metadata$/, replacement: own('node/music-metadata.ts') },
  { find: /^music-metadata-core$/, replacement: resolve(root, 'node_modules/music-metadata/lib/core.js') },
  { find: /^@shared\/file-addresses$/, replacement: own('file-addresses.ts') },
];

/** The page inside the Android app. Gradle puts what comes out into the APK. */
export default defineConfig({
  root: own('.'),
  base: '/',
  publicDir: resolve(root, 'src/renderer/public'),
  resolve: {
    alias: [
      ...nodeOnAndroid,
      { find: '@shared', replacement: resolve(root, 'src/shared') },
      { find: '@', replacement: resolve(root, 'src/renderer/src') },
    ],
  },
  define: { 'process.platform': '"android"' },
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'content-security-policy',
      transformIndexHtml: () => [
        {
          tag: 'meta',
          attrs: { 'http-equiv': 'Content-Security-Policy', content: androidContentSecurityPolicy() },
          injectTo: 'head-prepend',
        },
      ],
    },
  ],
  build: {
    outDir: resolve(root, 'android/app/src/main/assets/www'),
    emptyOutDir: true,
    // Android 8 and later keep their WebView up to date through the Play Store.
    target: 'chrome120',
  },
});
