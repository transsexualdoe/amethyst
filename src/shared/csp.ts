import { FILES_SCHEME } from './files';
import { PLUGINS_SCHEME } from './plugins';

/** The Cover Art Archive redirects pictures to servers of archive.org. */
export const COVER_SITES = [
  'https://*.mzstatic.com', 'https://*.apple.com', 'https://*.sndcdn.com',
  'https://coverartarchive.org', 'https://archive.org', 'https://*.archive.org',
];

export function phonePolicy(): string {
  return [
    "default-src 'self'",
    `img-src 'self' ${COVER_SITES.join(' ')}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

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
  const directives: Record<string, string[]> = {
    'default-src': ["'self'"],
    'script-src': ["'self'", plugins, 'https://js-cdn.music.apple.com'],
    'style-src': ["'self'", plugins, "'unsafe-inline'"],
    'img-src': ["'self'", files, plugins, 'data:', 'blob:', ...COVER_SITES],
    'media-src': ["'self'", files, plugins, 'blob:', 'https://*.apple.com', 'https://*.mzstatic.com'],
    'connect-src': ["'self'", files, plugins, 'https://lrclib.net', ...COVER_SITES],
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

  return textOf(directives);
}

/** The same for the Android app, which only plays the listener's own files. Android itself plays them, and serves the rest. */
export function androidContentSecurityPolicy(): string {
  return textOf({
    'default-src': ["'self'"],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', ...COVER_SITES],
    'connect-src': ["'self'", 'https://lrclib.net'],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'none'"],
  });
}

function textOf(directives: Record<string, string[]>): string {
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(' ')}`)
    .join('; ');
}
