import type { Track } from '@shared/track';
import type { Album } from '@/musickit/collections';

export type SortColumn = 'title' | 'artist' | 'album' | 'genre' | 'time' | 'plays' | 'dateAdded';
export type SortDirection = 'ascending' | 'descending';

export interface TrackSort {
  column: SortColumn;
  direction: SortDirection;
}

export type AlbumSort = 'artist' | 'title' | 'dateAdded' | 'year';

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
const LEADING_ARTICLE = /^(?:the|an?)\s+(?=\S)/i;

/** Alphabetical the way a record shop files names: “The Beacons” goes under B. */
export function compareText(a: string, b: string): number {
  return collator.compare(withoutArticle(a), withoutArticle(b));
}

function withoutArticle(text: string): string {
  return text.replace(LEADING_ARTICLE, '');
}

/**
 * Sorts songs by one column. Songs that tie keep their albums together and in
 * track order, whichever way the column is sorted. Blanks always come last.
 */
export function sortTracks(
  tracks: readonly Track[],
  sort: TrackSort,
  playCount: (track: Track) => number,
): Track[] {
  return sortByTrack(tracks, (track) => track, sort, playCount);
}

/** Does the same for things that belong to a song, such as rows of a table. */
export function sortByTrack<T>(
  items: readonly T[],
  trackOf: (item: T) => Track,
  sort: TrackSort,
  playCount: (track: Track) => number,
): T[] {
  const tracks = items.map(trackOf);
  const artist = ranksOf(tracks, (track) => track.artist);
  const album = ranksOf(tracks, (track) => track.album);
  const title = ranksOf(tracks, (track) => track.title);

  const primary: Record<SortColumn, () => (track: Track) => number | null> = {
    title: () => title,
    artist: () => artist,
    album: () => album,
    genre: () => ranksOf(tracks, (track) => track.genre),
    time: () => (track) => track.durationMs,
    plays: () => playCount,
    dateAdded: () => (track) => timestamp(track.dateAdded),
  };
  const value = primary[sort.column]();
  const sign = sort.direction === 'ascending' ? 1 : -1;

  return items
    .map((item, index) => {
      const track = tracks[index]!;
      return {
        item,
        value: value(track),
        ties: [artist(track), album(track), track.discNumber ?? 1, track.trackNumber ?? 0, title(track)],
      };
    })
    .sort((a, b) => {
      if (a.value !== b.value) {
        if (a.value === null) return 1;
        if (b.value === null) return -1;
        return (a.value - b.value) * sign;
      }
      for (let index = 0; index < a.ties.length; index += 1) {
        const difference = (a.ties[index] ?? -1) - (b.ties[index] ?? -1);
        if (difference !== 0) return difference;
      }
      return 0;
    })
    .map(({ item }) => item);
}

const byName = (a: Album, b: Album) => compareText(a.title, b.title);
const byYear = (a: Album, b: Album) => (a.releaseDate ?? '').localeCompare(b.releaseDate ?? '');
const ALBUM_ORDERS: Record<AlbumSort, (a: Album, b: Album) => number> = {
  title: (a, b) => byName(a, b) || compareText(a.artist, b.artist),
  artist: (a, b) => compareText(a.artist, b.artist) || byYear(a, b) || byName(a, b),
  year: (a, b) => byYear(b, a) || byName(a, b),
  dateAdded: (a, b) => (timestamp(b.dateAdded) ?? 0) - (timestamp(a.dateAdded) ?? 0) || byName(a, b),
};

export function sortAlbums(albums: readonly Album[], by: AlbumSort): Album[] {
  return [...albums].sort(ALBUM_ORDERS[by]);
}

/**
 * Compares each distinct text once and gives it a number, because comparing
 * text properly is slow and a big library repeats the same names many times.
 */
function ranksOf(tracks: readonly Track[], read: (track: Track) => string | undefined): (track: Track) => number | null {
  const names = [...new Set(tracks.map(read))]
    .filter((name) => name !== undefined && name !== '')
    .map((name) => ({ name, sortName: withoutArticle(name!) }))
    .sort((a, b) => collator.compare(a.sortName, b.sortName));
  const ranks = new Map<string, number>();
  let rank = 0;
  names.forEach(({ name, sortName }, index) => {
    const before = names[index - 1];
    if (before && collator.compare(before.sortName, sortName) !== 0) rank += 1;
    ranks.set(name!, rank);
  });
  return (track) => ranks.get(read(track) ?? '') ?? null;
}

function timestamp(date: string | undefined): number | null {
  const time = date ? Date.parse(date) : Number.NaN;
  return Number.isNaN(time) ? null : time;
}
