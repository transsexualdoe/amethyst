import type { Route } from '@/stores/ui';
import { readPref, writePref } from './prefs';

const PREF = 'start';
const LIBRARY_VIEWS = new Set<Route['view']>(['mixes', 'mix', 'recently-added', 'artists', 'albums', 'songs', 'album', 'playlist']);

interface StartOptions {
  hasToken: boolean;
  /** Whether the web player is turned on. */
  hasWebPlayer: boolean;
  hasFiles?: boolean;
}

/** The page to open first: where the listener went last, or the welcome page. */
export function startPage({ hasToken, hasWebPlayer, hasFiles = false }: StartOptions): Route {
  if (hasToken) return { view: 'listen-now' };
  const { source } = readPref(PREF, { source: '' });
  if (source === 'web' && hasWebPlayer) return { view: 'web' };
  const hasLibrary = source === 'library' || (source === 'web' && hasFiles);
  return { view: hasLibrary ? 'songs' : 'welcome' };
}

/** Remembers whether the listener uses the web player or the library. */
export function rememberPage({ view }: Route): void {
  if (view === 'web') writePref(PREF, { source: 'web' });
  else if (LIBRARY_VIEWS.has(view)) writePref(PREF, { source: 'library' });
}
