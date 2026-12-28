import type { CurrentLyrics } from '@shared/current-lyrics';
import type { Track } from '@shared/track';
import { type Lyrics, addInterludes } from './model';
import type { LyricsResult } from './source';

interface ShareOptions {
  find: (track: Track, useLrclib: boolean, signal: AbortSignal) => Promise<LyricsResult>;
  publish: (lyrics: CurrentLyrics | null) => void;
}

/** Songs that are skipped at once are not looked up. */
const SETTLE_MS = 1_500;
const RETRY_MS = 20_000;
const MAX_ATTEMPTS = 3;

/** Keeps the lyrics of the current song where other programs on this PC can read them. */
export class LyricsSharer {
  readonly #options: ShareOptions;
  #track: Track | undefined;
  #useLrclib = false;
  #looking: AbortController | undefined;
  #timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: ShareOptions) {
    this.#options = options;
  }

  /** Call this whenever something about the player or the settings changed. */
  update(track: Track | undefined, useLrclib: boolean): void {
    if (track === this.#track && useLrclib === this.#useLrclib) return;
    this.#track = track;
    this.#useLrclib = useLrclib;
    this.#looking?.abort();
    clearTimeout(this.#timer);
    this.#options.publish(null);
    if (track) this.#lookLater(track, SETTLE_MS, 1);
  }

  #lookLater(track: Track, delayMs: number, attempt: number): void {
    const looking = new AbortController();
    this.#looking = looking;
    this.#timer = setTimeout(() => {
      void this.#options.find(track, this.#useLrclib, looking.signal).then((result) => {
        if (looking.signal.aborted) return;
        if (result.state === 'found') this.#options.publish(currentLyrics(track, result.lyrics));
        else if (result.state === 'failed' && attempt < MAX_ATTEMPTS) this.#lookLater(track, RETRY_MS, attempt + 1);
      });
    }, delayMs);
  }
}

export function currentLyrics(track: Track, lyrics: Lyrics): CurrentLyrics {
  return {
    trackName: track.title,
    artistName: track.artist,
    albumName: track.album,
    duration: track.durationMs / 1_000,
    syncedLyrics: lyrics.kind === 'synced' ? toLrc(lyrics) : null,
    plainLyrics: lyrics.lines.map((line) => line.text).join('\n'),
  };
}

function toLrc(lyrics: Lyrics): string {
  return addInterludes(lyrics.lines)
    .map((line) => `[${timeOf(line.startMs)}] ${line.text}`.trimEnd())
    .join('\n');
}

function timeOf(ms: number): string {
  const whole = Math.round(ms);
  return `${digits(whole / 60_000, 2)}:${digits((whole / 1_000) % 60, 2)}.${digits(whole % 1_000, 3)}`;
}

function digits(value: number, count: number): string {
  return String(Math.floor(value)).padStart(count, '0');
}
