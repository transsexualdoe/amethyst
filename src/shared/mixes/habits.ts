import type { ListeningHistory } from '../listening';
import { artistOf, plain, playCountKey, type Track } from '../track';

export const DAY = 86_400_000;
/** A play counts half as much after this long. */
const HALF_LIFE = 30 * DAY;
/** What a play counts that has no date, or is too long ago to be kept. */
const UNDATED = 0.25;

/** What is known about the listener at one moment. */
export interface ListeningBasis {
  history: ListeningHistory;
  /** Totals, which also hold plays from before their dates were kept. */
  playCounts: Record<string, number>;
  now: Date;
}

/** A song, and what the listener does with it. */
export interface HeardSong {
  key: string;
  track: Track;
  artist: string;
  genre: string;
  /** All plays ever. */
  total: number;
  /** Times of the latest plays, oldest first. */
  plays: readonly number[];
  skips: number;
  /** 0 for a song that was never played, and more the more and the later it was. */
  liking: number;
}

export interface Taste {
  /** How much is liked, by name. */
  liking: Map<string, number>;
  /** The names as they are written, most liked first. Without those that were never played. */
  favourites: { id: string; name: string }[];
  /** The liking of the most liked one, to compare others with. */
  highest: number;
}

export interface Habits {
  songs: HeardSong[];
  artists: Taste;
  genres: Taste;
  /** When dates began to be kept; `null` before the first play. */
  since: number | null;
}

export function readHabits(library: readonly Track[], { history, playCounts, now }: ListeningBasis): Habits {
  const time = now.getTime();
  const songs = new Map<string, HeardSong>();
  for (const track of library) {
    const key = playCountKey(track);
    if (songs.has(key) || !isOwnFile(track)) continue;
    const { plays, skips } = own(history, key) ?? { plays: [], skips: 0 };
    const total = Math.max(own(playCounts, key) ?? 0, plays.length);
    const dated = plays.reduce((sum, play) => sum + fading(time - play, HALF_LIFE), 0);
    // A song that is played as often as it is skipped is liked about half as much.
    const patience = (total + 1) / (total + 1 + skips);
    songs.set(key, {
      key,
      track,
      artist: plain(track.albumArtist || track.artist),
      genre: plain(track.genre ?? ''),
      total,
      plays,
      skips,
      liking: (dated + UNDATED * (total - plays.length)) * patience,
    });
  }

  const heard = [...songs.values()];
  // Everything that was played counts here, also songs that left the library since.
  const first = Object.values(history).reduce((oldest, { plays }) => Math.min(oldest, plays[0] ?? Infinity), Infinity);
  return {
    songs: heard,
    artists: tasteIn(heard, (song) => song.artist, artistOf),
    genres: tasteIn(heard, (song) => song.genre, (track) => track.genre ?? ''),
    since: Number.isFinite(first) ? first : null,
  };
}

/** From 1 for something that just happened towards 0, half as much after each half-life. */
export function fading(age: number, halfLife: number): number {
  return 0.5 ** (Math.max(age, 0) / halfLife);
}

/** Songs without a name for it are left out, because they have nothing in common. */
function tasteIn(songs: readonly HeardSong[], idOf: (song: HeardSong) => string, nameOf: (track: Track) => string): Taste {
  const liking = new Map<string, number>();
  const names = new Map<string, string>();
  for (const song of songs) {
    const id = idOf(song);
    if (!id || song.liking === 0) continue;
    liking.set(id, (liking.get(id) ?? 0) + song.liking);
    if (!names.has(id)) names.set(id, nameOf(song.track));
  }
  const favourites = [...liking].sort((a, b) => b[1] - a[1]).map(([id]) => ({ id, name: names.get(id)! }));
  return { liking, favourites, highest: liking.get(favourites[0]?.id ?? '') ?? 0 };
}

/** Mixes are made from the listener's own files, never from Apple Music. */
function isOwnFile({ source }: Track): boolean {
  return source === 'file';
}

/** IDs come from outside, and must not find what every object has, such as `constructor`. */
function own<T>(record: Record<string, T>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined;
}
