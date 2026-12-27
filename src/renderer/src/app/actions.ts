import type { Lookup } from '@shared/files';
import type { Track } from '@shared/track';
import { formatCount } from '@/lib/format';
import { songsOnAlbum } from '@/lib/library-views';
import type { Collection } from '@/musickit/collections';
import { musicError, toMusicError } from '@/musickit/errors';
import type { NewPlaylistOptions, PlaylistTarget } from '@/stores/playlists';
import type { Stores } from './create-stores';

export type Actions = ReturnType<typeof createActions>;

/** What the listener can do that involves more than one part of the app. */
export function createActions(stores: Stores) {
  const { catalog, report, ui, library, files, session, playlists, player, bridge } = stores;
  const { toast, navigate } = ui.getState();

  /** Runs a command and shows a message if it fails. */
  const attempt = async (work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (error) {
      report(toMusicError(error));
    }
  };

  const tracksOf = async (collection: Collection): Promise<Track[]> => {
    if (collection.kind !== 'album' && collection.kind !== 'playlist') return [];
    const isOnAlbum = collection.kind === 'album' && collection.source === 'library';
    // Songs that are already on this computer do not have to be loaded.
    const known = isOnAlbum ? songsOnAlbum(library.getState().songs, collection.id) : [];
    const tracks = known.length > 0 ? known : await catalog.tracksOf(collection);
    if (tracks.length === 0) throw musicError('unavailable');
    return tracks;
  };

  /** Apple's page knows where its songs belong; the app does not. */
  const isInWebPlayer = (track: Track) => {
    const { mode, current } = player.getState();
    return mode === 'web' && current?.track.id === track.id;
  };

  const queued = (count: number, place: string) => toast({ text: `${formatCount(count, 'song')} added to ${place}` });

  return {
    open(item: Collection): void {
      if (item.kind === 'station') {
        void player.getState().playStation(item);
        return;
      }
      if (item.kind === 'artist') {
        navigate(item.source === 'library' ? { view: 'artists', name: item.title } : { view: 'artist', id: item.id });
        return;
      }
      navigate({ view: item.kind, id: item.id, source: item.source });
    },

    play: (item: Collection, options: { shuffle: boolean } = { shuffle: false }) =>
      attempt(async () => {
        if (item.kind === 'station') return player.getState().playStation(item);
        await player.getState().playTracks(await tracksOf(item), options);
      }),

    playNext: (item: Collection | readonly Track[]) =>
      attempt(async () => {
        const tracks = isTracks(item) ? item : await tracksOf(item);
        if (await player.getState().playNext(tracks)) queued(tracks.length, 'the top of Up Next');
      }),

    playLater: (item: Collection | readonly Track[]) =>
      attempt(async () => {
        const tracks = isTracks(item) ? item : await tracksOf(item);
        if (await player.getState().playLater(tracks)) queued(tracks.length, 'Up Next');
      }),

    addToPlaylist: (target: PlaylistTarget, name: string, item: Collection | readonly Track[]) =>
      attempt(async () => {
        const tracks = isTracks(item) ? item : await tracksOf(item);
        await playlists.getState().addTo(target, tracks);
        toast({
          text: `${formatCount(tracks.length, 'song')} added to “${name}”`,
          action: { label: 'Show', run: () => navigate({ view: 'playlist', ...target }) },
        });
      }),

    newPlaylistFrom: (item: Collection | readonly Track[]) =>
      attempt(async () => {
        const tracks = isTracks(item) ? item : await tracksOf(item);
        ui.getState().openDialog({ type: 'new-playlist', tracks });
      }),

    async createPlaylist(options: NewPlaylistOptions): Promise<void> {
      const target = await playlists.getState().create(options);
      navigate({ view: 'playlist', ...target });
    },

    /** Copies an Apple Music playlist to this computer, where it can be changed freely. */
    copyPlaylist: (playlist: { id: string; name: string }) =>
      attempt(async () => {
        const { tracks } = await catalog.playlist(playlist.id, 'library');
        const target = await playlists.getState().create({ name: playlist.name, place: 'local', tracks });
        navigate({ view: 'playlist', ...target });
      }),

    addToLibrary: (item: Collection | readonly Track[]) =>
      attempt(async () => {
        if (!session.getState().isSignedIn) throw musicError('sign-in-required');
        if (isTracks(item)) {
          await catalog.addToLibrary({ songs: item.flatMap((track) => track.catalogId ?? []) });
        } else {
          await catalog.addToLibrary({ [`${item.kind}s`]: [item.id] });
        }
        toast({ text: 'Added to your library. Apple may need a minute to show it.' });
        // Apple accepts the request first and carries it out a moment later.
        setTimeout(() => void library.getState().refresh(), 8_000);
      }),

    isInWebPlayer,

    goToAlbum: (track: Track) =>
      attempt(async () => {
        if (isInWebPlayer(track)) return navigate({ view: 'web' });
        if (track.source === 'file' && !track.libraryAlbumId) return navigate({ view: 'songs' });
        if (track.libraryAlbumId) {
          navigate({ view: 'album', id: track.libraryAlbumId, source: 'library' });
          return;
        }
        const { albumId } = await catalog.placeOf(track);
        if (!albumId) throw musicError('not-found');
        navigate({ view: 'album', id: albumId, source: 'catalog' });
      }),

    goToArtist: (track: Track) =>
      attempt(async () => {
        if (isInWebPlayer(track)) return navigate({ view: 'web' });
        if (track.source === 'file') return navigate({ view: 'artists', name: track.albumArtist ?? track.artist });
        const { artistId } = await catalog.placeOf(track);
        navigate(
          artistId
            ? { view: 'artist', id: artistId }
            : { view: 'artists', name: track.albumArtist ?? track.artist },
        );
      }),

    /** Asks for a folder with music files, and shows the library that fills with them. */
    addMusicFolder: () =>
      attempt(async () => {
        if (!(await files.getState().addFolder())) return;
        ui.getState().closeDialog();
        navigate({ view: 'songs' });
      }),

    chooseItunesLibrary: () =>
      attempt(async () => {
        const choice = await files.getState().chooseLibrary();
        if (choice === 'unreadable') {
          toast({ text: 'That file is not a library exported from iTunes.', tone: 'problem' });
        } else if (choice === 'chosen') {
          const { library: chosen } = files.getState();
          if (chosen) toast({ text: `${formatCount(chosen.matched, 'song')} found in “${chosen.name}”` });
        }
      }),

    /** Looks for the missing details of a file once more, or takes wrong ones away. */
    lookUpDetails: (track: Track, lookup: Lookup) =>
      attempt(async () => {
        await files.getState().lookUp(track.id, lookup);
        if (lookup === 'again') toast({ text: `Looking up “${track.title}”. If anything is found, it will appear.` });
      }),

    signIn: () => attempt(() => session.getState().signIn()),
    signOut: () => attempt(() => session.getState().signOut()),

    async copyLink(url: string): Promise<void> {
      await navigator.clipboard.writeText(url);
      toast({ text: 'Link copied' });
    },

    openExternal: (url: string) => void bridge.openExternal(url),
  };
}

function isTracks(item: Collection | readonly Track[]): item is readonly Track[] {
  return Array.isArray(item);
}
