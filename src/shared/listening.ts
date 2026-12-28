import type { ListenEvent } from './listen-tracker';

/** What is remembered about listening to one song, to make mixes from. */
export interface SongListening {
  /** When it was played, in milliseconds since 1970, oldest first. */
  plays: number[];
  /** How often the listener moved on within the first seconds. */
  skips: number;
}

/** A song that was played or skipped on a phone, for the open window. */
export interface HeardOnPhone {
  key: string;
  event: ListenEvent;
  /** All plays of it, with this one. */
  total: number;
}

/** By the same keys as the play counts. */
export type ListeningHistory = Record<string, SongListening>;

/** Enough to see a habit. The total of all plays is kept elsewhere. */
export const KEPT_PLAYS = 50;

const nothing: SongListening = { plays: [], skips: 0 };

export function withPlay(song: SongListening = nothing, time: number): SongListening {
  return { ...song, plays: [...song.plays, time].slice(-KEPT_PLAYS) };
}

export function withSkip(song: SongListening = nothing): SongListening {
  return { ...song, skips: song.skips + 1 };
}
