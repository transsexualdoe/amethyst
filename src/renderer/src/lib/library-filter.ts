import type { Track } from '@shared/track';
import { compareText } from './sort';

/** The choices made in the column browser; `null` means “All”. */
export interface ColumnSelection {
  genre: string | null;
  artist: string | null;
  album: string | null;
}

export interface ColumnValue {
  value: string;
  count: number;
}

export interface BrowserColumns {
  genres: ColumnValue[];
  artists: ColumnValue[];
  albums: ColumnValue[];
}

const UNKNOWN = 'Unknown';

const genreOf = (track: Track) => track.genre || UNKNOWN;
export const artistOf = (track: Track) => track.albumArtist || track.artist || UNKNOWN;
const albumOf = (track: Track) => track.album || UNKNOWN;

/** What each column lists. Every column is narrowed by the ones to its left. */
export function browseColumns(tracks: readonly Track[], selection: ColumnSelection): BrowserColumns {
  const inGenre = selection.genre ? tracks.filter((track) => genreOf(track) === selection.genre) : tracks;
  const byArtist = selection.artist ? inGenre.filter((track) => artistOf(track) === selection.artist) : inGenre;
  return {
    genres: countValues(tracks, genreOf),
    artists: countValues(inGenre, artistOf),
    albums: countValues(byArtist, albumOf),
  };
}

/** Drops choices to the right that no longer match a choice further left. */
export function narrowSelection(tracks: readonly Track[], selection: ColumnSelection): ColumnSelection {
  const { genre } = selection;
  const inGenre = genre ? tracks.filter((track) => genreOf(track) === genre) : tracks;
  const artist = inGenre.some((track) => artistOf(track) === selection.artist) ? selection.artist : null;
  const byArtist = artist ? inGenre.filter((track) => artistOf(track) === artist) : inGenre;
  const keepsAlbum =
    artist === selection.artist && byArtist.some((track) => albumOf(track) === selection.album);
  return { genre, artist, album: keepsAlbum ? selection.album : null };
}

export function filterTracks(tracks: readonly Track[], selection: ColumnSelection, text: string): Track[] {
  const { genre, artist, album } = selection;
  return tracks.filter(
    (track) =>
      (genre === null || genreOf(track) === genre) &&
      (artist === null || artistOf(track) === artist) &&
      (album === null || albumOf(track) === album) &&
      matchesText(track, text),
  );
}

/** Whether every word appears somewhere in the song's details. */
export function matchesText(track: Track, text: string): boolean {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = searchText(track);
  return words.every((word) => haystack.includes(word));
}

const searchTexts = new WeakMap<Track, string>();

function searchText(track: Track): string {
  let text = searchTexts.get(track);
  if (text === undefined) {
    text = plain(`${track.title} ${track.artist} ${track.album} ${track.albumArtist ?? ''}`);
    searchTexts.set(track, text);
  }
  return text;
}

/** Lower case and without accents, so “deja vu” finds “Déjà Vu”. */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function countValues(tracks: readonly Track[], read: (track: Track) => string): ColumnValue[] {
  const counts = new Map<string, number>();
  for (const track of tracks) counts.set(read(track), (counts.get(read(track)) ?? 0) + 1);
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => compareText(a.value, b.value));
}
