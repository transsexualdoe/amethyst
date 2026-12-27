import { readFile } from 'node:fs/promises';
import { contentSecurityPolicy } from '@shared/csp';
import { net, protocol } from 'electron';
import { contentType, resolveAsset } from './app-files';

const APP_HOST = 'amethyst.localhost';
export const APP_ORIGIN = `http://${APP_HOST}`;

/**
 * Serves the built page at `http://amethyst.localhost`, without opening a port.
 *
 * Apple's sign-in window reports back to the page's web origin. Pages loaded
 * from `file://` or a custom scheme have none, so signing in would never
 * finish. Browsers also treat `*.localhost` as secure, which DRM requires.
 */
export function serveApp(root: string): void {
  protocol.handle('http', async (request) => {
    const { host, pathname } = new URL(request.url);
    if (host !== APP_HOST) return net.fetch(request, { bypassCustomProtocolHandlers: true });

    const path = resolveAsset(root, pathname);
    if (!path || request.method !== 'GET') return new Response('Not found', { status: 404 });
    try {
      return new Response(new Uint8Array(await readFile(path)), {
        headers: {
          'Content-Type': contentType(path),
          'Content-Security-Policy': contentSecurityPolicy({ dev: false }),
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'Cache-Control': 'no-cache',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });
}
