import type { Track } from '@shared/track';
import type { AppleMusicApi } from '@/musickit/api';
import { MusicError } from '@/musickit/errors';
import { parseLrc } from './lrc';
import type { Lyrics } from './model';
import { parseTtml } from './ttml';

export type LyricsResult =
  | { state: 'found'; lyrics: Lyrics; source: 'Apple Music' | 'LRCLIB' }
  | { state: 'instrumental' }
  | { state: 'none'; lrclibAllowed: boolean }
  /** No answer; looking again later may work. */
  | { state: 'failed' };

interface LyricsOptions {
  api: Pick<AppleMusicApi, 'get'>;
  storefront: () => string;
  fetch?: typeof fetch;
}

interface LrclibAnswer {
  instrumental?: boolean;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

const LRCLIB_URL = 'https://lrclib.net/api/get';
const TIMEOUT_MS = 10_000;
const MAX_REMEMBERED = 100;

/**
 * Finds lyrics for a song.
 *
 * Apple's public API has no lyrics. Its own apps read them from an endpoint
 * that is not documented and that Apple normally closes to other apps, so it
 * is tried once and then left alone for the session. The fallback is LRCLIB, a
 * free community collection, used only if the listener has turned it on.
 */
export class LyricsSource {
  readonly #options: LyricsOptions;
  readonly #found = new Map<string, LyricsResult>();
  #appleRefuses = false;

  constructor(options: LyricsOptions) {
    this.#options = options;
  }

  async find(track: Track, useLrclib: boolean, signal?: AbortSignal): Promise<LyricsResult> {
    if (track.live) return { state: 'none', lrclibAllowed: useLrclib };
    const key = `${useLrclib ? 'any' : 'apple'}:${track.catalogId ?? `${track.id}:${track.artist}:${track.title}`}`;
    const known = this.#found.get(key);
    if (known) return known;

    const result = await this.#look(track, useLrclib, signal);
    if (result.state === 'failed') return result;
    this.#found.set(key, result);
    if (this.#found.size > MAX_REMEMBERED) this.#found.delete(this.#found.keys().next().value!);
    return result;
  }

  async #look(track: Track, useLrclib: boolean, signal?: AbortSignal): Promise<LyricsResult> {
    try {
      const lyrics = await this.#askApple(track, signal);
      if (lyrics) return { state: 'found', lyrics, source: 'Apple Music' };
      if (!useLrclib) return { state: 'none', lrclibAllowed: false };
      return await this.#askLrclib(track, signal);
    } catch {
      return { state: 'failed' };
    }
  }

  async #askApple(track: Track, signal?: AbortSignal): Promise<Lyrics | null> {
    if (!track.catalogId) return null;
    const song = `/v1/catalog/${this.#options.storefront()}/songs/${track.catalogId}`;
    for (const endpoint of ['syllable-lyrics', 'lyrics']) {
      if (this.#appleRefuses) return null;
      try {
        const { data } = await this.#options.api.get<{ data?: { attributes?: { ttml?: string } }[] }>(
          `${song}/${endpoint}`,
          undefined,
          signal,
        );
        const lyrics = parseTtml(data?.[0]?.attributes?.ttml ?? '');
        if (lyrics) return lyrics;
      } catch (error) {
        if (!(error instanceof MusicError)) throw error;
        if (error.code === 'offline') throw error;
        if (error.code === 'not-connected') return null;
        if (error.code === 'not-found') continue;
        this.#appleRefuses = true;
      }
    }
    return null;
  }

  async #askLrclib(track: Track, signal?: AbortSignal): Promise<LyricsResult> {
    const url = new URL(LRCLIB_URL);
    url.searchParams.set('artist_name', track.artist);
    url.searchParams.set('track_name', track.title);
    url.searchParams.set('album_name', track.album);
    const seconds = Math.round(track.durationMs / 1_000);
    if (seconds > 0) url.searchParams.set('duration', String(seconds));

    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const response = await (this.#options.fetch ?? fetch)(url, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.status === 404) return { state: 'none', lrclibAllowed: true };
    if (!response.ok) return { state: 'failed' };

    const answer = (await response.json()) as LrclibAnswer;
    if (answer.instrumental) return { state: 'instrumental' };
    const lyrics = parseLrc(answer.syncedLyrics ?? '') ?? parseLrc(answer.plainLyrics ?? '');
    return lyrics ? { state: 'found', lyrics, source: 'LRCLIB' } : { state: 'none', lrclibAllowed: true };
  }
}
