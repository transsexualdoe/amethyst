import type { Track } from '@shared/track';
import type { Album } from '@/musickit/collections';

/** The albums that the tags of these files describe. */
export function fileAlbums(tracks: readonly Track[]): Album[] {
  const byAlbum = new Map<string, Track[]>();
  for (const track of tracks) {
    if (!track.libraryAlbumId) continue;
    const songs = byAlbum.get(track.libraryAlbumId);
    if (songs) songs.push(track);
    else byAlbum.set(track.libraryAlbumId, [track]);
  }
  return [...byAlbum].map(([id, songs]) => {
    /** Some files of an album may lack a tag that others have. */
    const any = <Key extends keyof Track>(key: Key) => songs.find((song) => song[key] !== undefined)?.[key];
    const artists = new Set(songs.map((song) => song.artist));
    const optional = {
      genre: any('genre'),
      releaseDate: any('releaseDate'),
      artwork: any('artwork'),
      dateAdded: songs.flatMap((song) => song.dateAdded ?? []).sort().at(-1),
    };
    return {
      kind: 'album',
      id,
      source: 'library',
      title: songs[0]!.album,
      artist: any('albumArtist') ?? (artists.size === 1 ? songs[0]!.artist : 'Various Artists'),
      trackCount: songs.length,
      explicit: false,
      ...(Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)) as Partial<Album>),
    };
  });
}
