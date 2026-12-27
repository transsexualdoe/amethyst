import type { Track } from '@shared/track';
import { create } from 'zustand';
import { fileAlbums } from '@/files/file-albums';
import type { Cache } from '@/lib/cache';
import type { Playlist } from '@/musickit/collections';
import { type MusicError, toMusicError } from '@/musickit/errors';
import type { Library, LibraryProgress } from '@/musickit/library';

/** Everything the listener has: from Apple Music, and in files on this PC. */
export interface LibraryState extends Library {
  /** About Apple's part only; `empty` means signed out. */
  status: 'empty' | 'loading' | 'ready' | 'failed';
  isRefreshing: boolean;
  progress: LibraryProgress | null;
  error: MusicError | null;

  /** Shows the copy saved on this computer, then brings it up to date. */
  open(): Promise<void>;
  refresh(): Promise<void>;
  /** Replaces the songs from files on this PC. */
  showFiles(tracks: readonly Track[]): void;
  /** Removes everything of Apple's, for signing out. */
  forget(): Promise<void>;
  addPlaylist(playlist: Playlist): void;
}

interface LibraryOptions {
  cache: Cache;
  load: (options: {
    signal: AbortSignal;
    onProgress: (progress: LibraryProgress) => void;
  }) => Promise<Library>;
}

const CACHE_KEY = 'library';
const nothing: Library = { songs: [], albums: [], playlists: [] };

export function createLibraryStore({ cache, load }: LibraryOptions) {
  /** The refresh in progress. Signing out aborts it, so its result is ignored. */
  let running: { controller: AbortController; done: Promise<void> } | null = null;
  let generation = 0;
  let apple: Pick<Library, 'songs' | 'albums'> = nothing;
  let files: Pick<Library, 'songs' | 'albums'> = nothing;
  const both = () => ({ songs: [...apple.songs, ...files.songs], albums: [...apple.albums, ...files.albums] });

  return create<LibraryState>()((set, get) => {
    const showApple = ({ songs, albums, playlists }: Library, status: LibraryState['status']) => {
      apple = { songs, albums };
      set({ ...both(), playlists, status });
    };

    const refresh = async (signal: AbortSignal) => {
      set((state) => ({
        isRefreshing: true,
        error: null,
        status: state.status === 'ready' ? 'ready' : 'loading',
      }));
      try {
        const library = await load({
          signal,
          onProgress: (progress) => {
            if (!signal.aborted) set({ progress });
          },
        });
        if (signal.aborted) return;
        showApple(library, 'ready');
        await cache.set(CACHE_KEY, library).catch(() => undefined);
        // Signing out may have emptied the cache just before that finished.
        if (signal.aborted) await cache.clear().catch(() => undefined);
      } catch (error) {
        if (signal.aborted) return;
        set((state) => ({ error: toMusicError(error), status: state.status === 'ready' ? 'ready' : 'failed' }));
      } finally {
        if (!signal.aborted) set({ isRefreshing: false, progress: null });
      }
    };

    return {
      ...nothing,
      status: 'empty',
      isRefreshing: false,
      progress: null,
      error: null,

      async open() {
        const opened = generation;
        const saved = await cache.get<Library>(CACHE_KEY).catch(() => undefined);
        if (opened !== generation) return;
        if (saved) showApple(saved, 'ready');
        await get().refresh();
      },

      refresh() {
        if (running) return running.done;
        const controller = new AbortController();
        const done = refresh(controller.signal).finally(() => {
          if (running?.controller === controller) running = null;
        });
        running = { controller, done };
        return done;
      },

      async forget() {
        generation += 1;
        running?.controller.abort();
        running = null;
        showApple(nothing, 'empty');
        set({ isRefreshing: false, progress: null, error: null });
        await cache.clear().catch(() => undefined);
      },

      showFiles(tracks) {
        files = { songs: [...tracks], albums: fileAlbums(tracks) };
        set(both());
      },

      addPlaylist: (playlist) => set((state) => ({ playlists: [...state.playlists, playlist] })),
    };
  });
}
