import { create } from 'zustand';
import {
  addTracks,
  createPlaylist,
  deletePlaylist,
  type LocalPlaylist,
  removeTracksAt,
  renamePlaylist,
  uniquePlaylistName,
} from '@shared/local-playlists';
import { isSameTrack, type Track } from '@shared/track';
import type { Playlist } from '@/musickit/collections';

/** Where a playlist lives: on this computer, or in the Apple Music library. */
export interface PlaylistTarget {
  source: 'local' | 'library';
  id: string;
}

export interface NewPlaylistOptions {
  name: string;
  place: PlaylistTarget['source'];
  tracks?: readonly Track[];
}

export interface PlaylistsState {
  local: LocalPlaylist[];
  /** Goes up when an Apple Music playlist was changed, so an open page can reload it. */
  revision: number;

  create(options: NewPlaylistOptions): Promise<PlaylistTarget>;
  addTo(target: PlaylistTarget, tracks: readonly Track[]): Promise<void>;
  rename(id: string, name: string): void;
  remove(id: string): void;
  removeAt(id: string, positions: number[]): void;
  /** Playlists hold copies of songs, which follow the files here. */
  updateFiles(tracks: readonly Track[]): void;
}

interface PlaylistsOptions {
  initial: LocalPlaylist[];
  save: (playlists: LocalPlaylist[]) => Promise<void>;
  apple: {
    create: (name: string, tracks: readonly Track[]) => Promise<Playlist>;
    add: (id: string, tracks: readonly Track[]) => Promise<void>;
  };
  onSaveFailed?: () => void;
}

export function createPlaylistsStore({ initial, save, apple, onSaveFailed }: PlaylistsOptions) {
  return create<PlaylistsState>()((set, get) => {
    const change = (update: (playlists: LocalPlaylist[], now: string) => LocalPlaylist[]) => {
      const local = update(get().local, new Date().toISOString());
      set({ local });
      save(local).catch(() => onSaveFailed?.());
    };

    return {
      local: initial,
      revision: 0,

      async create({ name, place, tracks = [] }) {
        if (place === 'library') {
          const playlist = await apple.create(name, tracks);
          return { source: 'library', id: playlist.id };
        }
        const id = crypto.randomUUID();
        const names = get().local.map((playlist) => playlist.name);
        change((playlists, now) =>
          createPlaylist(playlists, { id, name: uniquePlaylistName(name.trim(), names), tracks: [...tracks], now }),
        );
        return { source: 'local', id };
      },

      async addTo({ source, id }, tracks) {
        if (source === 'local') {
          change((playlists, now) => addTracks(playlists, id, [...tracks], now));
          return;
        }
        await apple.add(id, tracks);
        set((state) => ({ revision: state.revision + 1 }));
      },

      rename: (id, name) => change((playlists, now) => renamePlaylist(playlists, id, name, now)),
      remove: (id) => change((playlists) => deletePlaylist(playlists, id)),
      updateFiles(tracks) {
        const latest = new Map(tracks.map((track) => [track.id, track]));
        const isOld = (track: Track) => {
          const now = latest.get(track.id);
          return now !== undefined && !isSameTrack(track, now);
        };
        if (!get().local.some((playlist) => playlist.tracks.some(isOld))) return;
        change((playlists) =>
          playlists.map((playlist) =>
            playlist.tracks.some(isOld)
              ? { ...playlist, tracks: playlist.tracks.map((track) => latest.get(track.id) ?? track) }
              : playlist,
          ),
        );
      },
      removeAt: (id, positions) => change((playlists, now) => removeTracksAt(playlists, id, positions, now)),
    };
  });
}
