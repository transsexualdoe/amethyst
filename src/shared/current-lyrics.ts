/**
 * The lyrics of the song that is playing, for other programs on this PC such
 * as a Dynamic Island. The names are those of LRCLIB's answers, so a program
 * that can read those can read this.
 */
export interface CurrentLyrics {
  trackName: string;
  artistName: string;
  albumName: string;
  /** In seconds. */
  duration: number;
  /** LRC, or `null` when the lyrics have no times. */
  syncedLyrics: string | null;
  plainLyrics: string;
}
