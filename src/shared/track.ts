/** Artwork as Apple describes it: a template URL holding `{w}` and `{h}`. */
export interface Artwork {
  url: string;
  width?: number;
  height?: number;
  /** Dominant colour as six hex digits, without `#`. */
  bgColor?: string;
}

/**
 * One song, in the shape the whole app uses. It holds everything needed to
 * play the song again later, so it can be cached or kept in a playlist file.
 */
export interface Track {
  /** Apple's ID: digits for the catalogue, `i.…` for the user's library. Files on this PC have `file:…`. */
  id: string;
  source: 'catalog' | 'library' | 'file';
  /** The matching catalogue ID of a library song, when Apple knows one. */
  catalogId?: string;
  title: string;
  artist: string;
  album: string;
  albumArtist?: string;
  genre?: string;
  durationMs: number;
  trackNumber?: number;
  discNumber?: number;
  releaseDate?: string;
  /** ISO date, taken from the album: Apple has no per-song date. */
  dateAdded?: string;
  artwork?: Artwork;
  explicit: boolean;
  /**
   * Apple's own playback data, kept exactly as received. Songs without it are
   * listed but cannot be streamed, such as ones that are not out yet. For a
   * file on this PC it holds the address to play it from.
   */
  playParams?: Record<string, unknown>;
  previewUrl?: string;
  /** Public music.apple.com link. */
  url?: string;
  libraryAlbumId?: string;
  /** For files: some of this was not in the file, but found in Apple's catalogue. */
  hasFoundDetails?: boolean;
  /** A radio stream with no end, so no duration and no seeking. */
  live?: boolean;
}

/** Whether two copies of a song say the same, in whatever order. */
export function isSameTrack(a: Track, b: Track): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Track>;
  return [...keys].every((key) => a[key] === b[key] || JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

/** Library and catalogue copies of one song share a play count. */
export function playCountKey(track: Pick<Track, 'id' | 'catalogId'>): string {
  return track.catalogId ?? track.id;
}

/** Whoever the song is filed under in the library. */
export function artistOf(track: Pick<Track, 'albumArtist' | 'artist'>): string {
  return track.albumArtist || track.artist || 'Unknown';
}

/** Lower case and without accents, so “deja vu” finds “Déjà Vu”. */
export function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}
