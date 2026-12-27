import type { Track } from './track';

/** Songs are asked for by ID under this scheme, so the page never handles paths. */
export const FILES_SCHEME = 'amethyst-files';
export const FILE_ALBUM_PREFIX = 'file-album:';

export interface MusicFolder {
  path: string;
  /** The drive is not connected, or the folder was moved. */
  isMissing: boolean;
}

export interface FilesReport {
  folders: MusicFolder[];
  /** How far reading the folders has come; `null` when it is done. */
  scan: { done: number; total: number } | null;
  /** How many songs still wait for their missing details to be looked up. */
  lookingUp: number;
  /** The library exported from iTunes that gives songs their dates, and how many of them are in it. */
  library: { name: string; songs: number; matched: number } | null;
  /** All songs, left out when they are the same as before. */
  tracks?: Track[];
  /** Songs whose details were found, or taken away again. */
  changed?: Track[];
}

/** `again` looks for the details of a song once more; `decline` takes wrong ones away for good. */
export type Lookup = 'again' | 'decline';

/** What came of choosing a library from iTunes. */
export type LibraryChoice = 'chosen' | 'cancelled' | 'unreadable';

export const UNKNOWN_ARTIST = 'Unknown Artist';

/** Whether a tag is empty, or holds only what some programs write instead. */
export function isUnknown(text: string): boolean {
  return /^[\s<[("']*(unknown( (artist|album))?)?[\s>\])"']*$/i.test(text);
}

/** Whether a file lacks details that can be looked up. Without a length there is nothing to compare. */
export function isIncomplete({ artist, album, genre, releaseDate, artwork, durationMs }: Track): boolean {
  return durationMs > 0 && (isUnknown(artist) || isUnknown(album) || !genre || !releaseDate || !artwork);
}
