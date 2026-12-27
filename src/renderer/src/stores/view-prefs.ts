import { create } from 'zustand';
import { readPref, writePref } from '@/lib/prefs';
import type { AlbumSort, TrackSort } from '@/lib/sort';

export type Layout = 'list' | 'grid';

export interface ViewPrefsState {
  songSort: TrackSort;
  albumSort: AlbumSort;
  songsLayout: Layout;
  albumsLayout: Layout;
  /** Whether the Genre, Artist and Album columns are shown above the song list. */
  isColumnBrowserOpen: boolean;
  change(prefs: Partial<Omit<ViewPrefsState, 'change'>>): void;
}

const PREF = 'view';

/** How the listener likes to look at the library, remembered between launches. */
export function createViewPrefsStore() {
  return create<ViewPrefsState>()((set, get) => ({
    ...readPref(PREF, {
      songSort: { column: 'artist', direction: 'ascending' } as TrackSort,
      albumSort: 'artist' as AlbumSort,
      songsLayout: 'list' as Layout,
      albumsLayout: 'grid' as Layout,
      isColumnBrowserOpen: true,
    }),
    change(prefs) {
      set(prefs);
      const { songSort, albumSort, songsLayout, albumsLayout, isColumnBrowserOpen } = get();
      writePref(PREF, { songSort, albumSort, songsLayout, albumsLayout, isColumnBrowserOpen });
    },
  }));
}
