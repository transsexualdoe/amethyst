import { FILES_SCHEME } from './files';
import { PLUGINS_SCHEME } from './plugins';

/**
 * Content Security Policy for the app's own page.
 *
 * MusicKit is loaded from Apple's CDN and pulls in further scripts from there
 * when it plays HLS streams. Audio is fed through `blob:` URLs, and artwork
 * comes from `*.mzstatic.com`; those of the listener's files can come from elsewhere. The listener's own files have a scheme of their own.
 * So have plugins, whose files are only sent while the listener allows them. They can reach no other sites than the app.
 */
export function contentSecurityPolicy(options: { dev: boolean }): string {
  const files = `${FILES_SCHEME}:`;
  const plugins = `${PLUGINS_SCHEME}:`;
  /** Where covers found online are. The Cover Art Archive passes on to servers of archive.org. */
  const covers = ['https://*.sndcdn.com', 'https://coverartarchive.org', 'https://archive.org', 'https://*.archive.org'];
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", plugins, 'https://js-cdn.music.apple.com'],
    'style-src': ["'self'", plugins, "'unsafe-inline'"],
    'img-src': ["'self'", files, plugins, 'data:', 'blob:', 'https://*.mzstatic.com', 'https://*.apple.com', ...covers],
    'media-src': ["'self'", files, plugins, 'blob:', 'https://*.apple.com', 'https://*.mzstatic.com'],
    'connect-src': ["'self'", files, plugins, 'https://*.apple.com', 'https://*.mzstatic.com', 'https://lrclib.net', ...covers],
    'worker-src': ["'self'", 'blob:'],
    'font-src': ["'self'", plugins],
    'frame-src': ['https://*.apple.com'],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
    'frame-ancestors': ["'none'"],
  };

  if (options.dev) {
    // Vite's dev server injects an inline script and a live-reload socket.
    directives['script-src']?.push("'unsafe-inline'");
    directives['connect-src']?.push('ws://localhost:*');
  }

  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
