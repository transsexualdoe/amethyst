import type { Track } from '@shared/track';
import type { AppleMusicApi } from './api';
import { emptyIfMissing } from './catalog';
import type { Album, Playlist } from './collections';
import { MusicError, musicError } from './errors';
import { collectionFromResource, collectionsFromResources, tracksFromResources } from './mappers';
import type { Resource, ResourceList } from './resources';

export interface Library {
  songs: Track[];
  albums: Album[];
  playlists: Playlist[];
}

export interface LibraryProgress {
  loaded: number;
  total: number | undefined;
}

interface LoadOptions {
  signal?: AbortSignal;
  /** Reports songs, which take by far the longest. */
  onProgress?: (progress: LibraryProgress) => void;
}

/** Apple's limit on songs per request. */
const BATCH_SIZE = 100;

export async function loadLibrary(api: AppleMusicApi, options: LoadOptions = {}): Promise<Library> {
  const { signal } = options;
  const list = (kind: string) => emptyIfMissing(api.all(`/v1/me/library/${kind}`, { ...(signal && { signal }) }));
  const [songs, albumResources, playlistResources] = await Promise.all([
    loadSongs(api, options),
    list('albums'),
    list('playlists'),
  ]);
  const albums = collectionsFromResources(albumResources).filter((item) => item.kind === 'album');
  const playlists = collectionsFromResources(playlistResources).filter((item) => item.kind === 'playlist');
  return { songs: linkToAlbums(tracksFromResources(songs), albums), albums, playlists };
}

/** Songs only know when they were added through their album, so that is loaded with them. */
async function loadSongs(api: AppleMusicApi, { signal, onProgress }: LoadOptions): Promise<Resource[]> {
  const load = (parameters: Record<string, string>) =>
    emptyIfMissing(
      api.all('/v1/me/library/songs', {
        parameters,
        ...(signal && { signal }),
        ...(onProgress && { onProgress: (loaded, total) => onProgress({ loaded, total }) }),
      }),
    );
  try {
    return await load({ include: 'albums' });
  } catch (error) {
    const isAboutTheRequest =
      error instanceof MusicError && !['sign-in-expired', 'token-rejected', 'offline'].includes(error.code);
    if (!isAboutTheRequest) throw error;
    return load({});
  }
}

const nameOf = (title: string, artist: string) => `${title}\n${artist}`.toLowerCase();

/** Finds the album by name for songs that arrived without one. */
function linkToAlbums(songs: Track[], albums: readonly Album[]): Track[] {
  const byName = new Map(albums.map((album) => [nameOf(album.title, album.artist), album]));
  return songs.map((song) => {
    if (song.libraryAlbumId) return song;
    const album = byName.get(nameOf(song.album, song.artist));
    if (!album) return song;
    const dateAdded = song.dateAdded ?? album.dateAdded;
    return { ...song, libraryAlbumId: album.id, ...(dateAdded && { dateAdded }) };
  });
}

/** Creates a playlist in the Apple Music library, so it appears on all of the listener's devices. */
export async function createApplePlaylist(
  api: AppleMusicApi,
  name: string,
  tracks: readonly Track[] = [],
): Promise<Playlist> {
  const first = tracks.slice(0, BATCH_SIZE);
  const { data } = await api.send<ResourceList>('POST', '/v1/me/library/playlists', {
    attributes: { name },
    ...(first.length > 0 && { relationships: { tracks: { data: first.map(reference) } } }),
  });
  const playlist = data?.[0] && collectionFromResource(data[0]);
  if (playlist?.kind !== 'playlist') throw musicError('unknown');
  await addToApplePlaylist(api, playlist.id, tracks.slice(BATCH_SIZE));
  return playlist;
}

export async function addToApplePlaylist(api: AppleMusicApi, id: string, tracks: readonly Track[]): Promise<void> {
  for (let start = 0; start < tracks.length; start += BATCH_SIZE) {
    const batch = tracks.slice(start, start + BATCH_SIZE);
    // One after the other, so the songs keep their order.
    await api.send('POST', `/v1/me/library/playlists/${id}/tracks`, { data: batch.map(reference) });
  }
}

function reference(track: Track): { id: string; type: string } {
  return { id: track.id, type: track.source === 'library' ? 'library-songs' : 'songs' };
}
