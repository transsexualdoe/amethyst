import type { Track } from '@shared/track';
import type { Album } from '@/musickit/collections';
import { artistOf } from './library-filter';
import { compareText } from './sort';

/** The albums that hold at least one of these songs. */
export function albumsWith(songs: readonly Track[], albums: readonly Album[]): Album[] {
  const ids = new Set(songs.map((song) => song.libraryAlbumId));
  return albums.filter((album) => ids.has(album.id));
}

export interface LibraryArtist {
  name: string;
  songs: Track[];
}

/** Everyone in the library. Guests on an album count as part of the album’s artist. */
export function artistsIn(songs: readonly Track[]): LibraryArtist[] {
  const artists = new Map<string, Track[]>();
  for (const song of songs) {
    const name = artistOf(song);
    const list = artists.get(name);
    if (list) list.push(song);
    else artists.set(name, [song]);
  }
  return [...artists]
    .map(([name, list]) => ({ name, songs: list }))
    .sort((a, b) => compareText(a.name, b.name));
}

/** The songs of one album, in the order they are on it. */
export function songsOnAlbum(songs: readonly Track[], albumId: string): Track[] {
  return songs
    .filter((song) => song.libraryAlbumId === albumId)
    .sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1) || (a.trackNumber ?? 0) - (b.trackNumber ?? 0));
}
