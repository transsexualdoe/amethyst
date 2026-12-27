import { playCountKey, type Track } from '@shared/track';
import type { StoreApi } from 'zustand';
import type { LibraryState } from '@/stores/library';
import type { PlayerState } from '@/stores/player';
import type { PlaylistsState } from '@/stores/playlists';

type App = import('amethyst').App;
type Events = import('amethyst').Events;
type Song = import('amethyst').Song;
type Listener = (value: never) => void;

export interface Music {
  player: Pick<StoreApi<PlayerState>, 'getState' | 'subscribe'>;
  library: Pick<StoreApi<LibraryState>, 'getState' | 'subscribe'>;
  playlists: Pick<StoreApi<PlaylistsState>, 'getState'>;
}

interface AppApiOptions extends Music {
  version: string;
  openLink: (url: string) => void;
}

/** Plugins get songs from the app and hand them back, so these are whole tracks. */
const tracks = (songs: readonly Song[]) => songs as readonly Track[];

/** What plugins see of the app. Haptic devices, tokens and settings are left out on purpose. */
export function createAppApi({ version, player, library, playlists, openLink }: AppApiOptions): App {
  const now = () => player.getState();
  return {
    version,
    player: {
      get song() {
        return now().current?.track ?? null;
      },
      get isPlaying() {
        return now().status === 'playing';
      },
      get position() {
        return now().currentTime();
      },
      get duration() {
        return now().durationMs / 1_000;
      },
      get volume() {
        return now().volume;
      },
      get upNext() {
        const { entries, position } = now();
        return entries.slice(position + 1).map(({ track }) => track);
      },
      play: (songs, options) => now().playTracks(tracks(songs), options),
      toggle: () => now().toggle(),
      next: () => now().next(),
      previous: () => now().previous(),
      seek: (seconds) => now().seek(seconds),
      setVolume: (volume) => now().setVolume(Math.min(Math.max(volume, 0), 1)),
      playNext: async (songs) => void (await now().playNext(tracks(songs))),
      playLast: async (songs) => void (await now().playLater(tracks(songs))),
      playCount: (song) => now().playCounts[playCountKey(song as Track)] ?? 0,
    },
    library: {
      get songs() {
        return library.getState().songs;
      },
    },
    playlists: {
      get all() {
        return playlists.getState().local.map(({ id, name, tracks: songs }) => ({ id, name, songs }));
      },
      create: async (name, songs = []) =>
        (await playlists.getState().create({ name, place: 'local', tracks: tracks(songs) })).id,
      add: (id, songs) => playlists.getState().addTo({ source: 'local', id }, tracks(songs)),
    },
    openLink,
  };
}

/** Listens to one of the events plugins can hear, and answers with a way to stop. */
export function listenTo<Name extends keyof Events>(
  { player, library }: Music,
  event: Name,
  listener: (value: Events[Name]) => void,
): () => void {
  const tell = listener as Listener;
  switch (event) {
    case 'song-change':
      return player.subscribe(({ current }, before) => {
        if (current?.key !== before.current?.key) tell((current?.track ?? null) as never);
      });
    case 'play-change':
      return player.subscribe(({ status }, before) => {
        const isPlaying = status === 'playing';
        if (isPlaying !== (before.status === 'playing')) tell(isPlaying as never);
      });
    case 'library-change':
      return library.subscribe(({ songs }, before) => {
        if (songs !== before.songs) tell(songs as never);
      });
    default:
      throw new Error(`There is no event “${String(event)}”.`);
  }
}
