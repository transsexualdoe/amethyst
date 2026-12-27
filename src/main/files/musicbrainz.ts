import { setTimeout as sleep } from 'node:timers/promises';
import { isUnknown } from '@shared/files';
import type { Track } from '@shared/track';
import { z } from 'zod';
import { bareTitle, isSameAlbum, isSameArtist, withoutBrackets } from './details';

const SEARCH = 'https://musicbrainz.org/ws/2/recording';
const COVERS = 'https://coverartarchive.org/release-group';
/** It turns away many questions at random, also the first one, and answers a moment later. */
const BUSY = 503;
const MAX_TRIES = 5;
const BUSY_PAUSE_MS = 2_500;
const TIMEOUT_MS = 20_000;
const MAX_RESULTS = 50;
/** Many releases have no cover, but asking for each of them would take long. */
const MAX_RELEASES = 3;
const SAME_LENGTH_MS = 3_000;

const answerSchema = z.object({ recordings: z.array(z.unknown()) });
const recordingSchema = z.object({
  title: z.string(),
  length: z.number().nullish(),
  'artist-credit': z.array(z.object({ name: z.string() })),
  releases: z
    .array(
      z.object({
        title: z.string(),
        status: z.string().nullish(),
        'release-group': z.object({
          id: z.uuid(),
          'primary-type': z.string().nullish(),
          'secondary-types': z.array(z.string()).nullish(),
        }),
      }),
    )
    .default([]),
});

interface MusicBrainzOptions {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  version: string;
  wait?: (milliseconds: number) => Promise<void>;
}

/**
 * MusicBrainz, a free encyclopedia of music, and its archive of covers. It
 * needs no key, but wants to know which app is asking, once a second at most.
 */
export class MusicBrainz {
  readonly #fetch: MusicBrainzOptions['fetch'];
  readonly #wait: (milliseconds: number) => Promise<void>;
  readonly #headers: Record<string, string>;

  constructor({ fetch, version, wait = sleep }: MusicBrainzOptions) {
    this.#fetch = fetch;
    this.#wait = wait;
    this.#headers = { 'User-Agent': `Amethyst/${version} (desktop music player)` };
  }

  /** The address of the cover of a release that has this song, in any version by the same artist. */
  async findCover(track: Track): Promise<string | null> {
    const title = bareTitle(track.title);
    if (isUnknown(track.artist) || !title) return null;
    const url = new URL(SEARCH);
    url.searchParams.set('query', `recording:"${wordsOf(withoutBrackets(track.title))}" AND artist:(${wordsOf(track.artist)})`);
    url.searchParams.set('fmt', 'json');
    url.searchParams.set('limit', String(MAX_RESULTS));
    const response = await this.#ask(url.href);
    if (response.status === 400) return null;
    if (!response.ok) throw new Error(`MusicBrainz answered with ${response.status}`);
    const { recordings } = answerSchema.parse(await response.json());

    const scores = new Map<string, number>();
    for (const item of recordings) {
      const { data: recording } = recordingSchema.safeParse(item);
      if (!recording || bareTitle(recording.title) !== title) continue;
      if (!recording['artist-credit'].some(({ name }) => isSameArtist(name, track.artist))) continue;
      const isSameLength = Math.abs((recording.length ?? 0) - track.durationMs) <= SAME_LENGTH_MS;
      for (const { title: album, status, 'release-group': group } of recording.releases) {
        const score =
          (!isUnknown(track.album) && isSameAlbum(album, track.album) ? 8 : 0) +
          (group['secondary-types']?.length ? 0 : 4) +
          (status === 'Official' ? 2 : 0) +
          (isSameLength ? 1 : 0);
        scores.set(group.id, Math.max(score, scores.get(group.id) ?? 0));
      }
    }
    const best = [...scores].sort(([, a], [, b]) => b - a).slice(0, MAX_RELEASES);
    for (const [id] of best) {
      const cover = `${COVERS}/${id}/front-500`;
      const { ok, status } = await this.#ask(cover, 'HEAD');
      if (ok) return cover;
      if (status !== 404) throw new Error(`The Cover Art Archive answered with ${status}`);
    }
    return null;
  }

  async #ask(url: string, method = 'GET'): Promise<Response> {
    for (let attempt = 1; ; attempt += 1) {
      const signal = AbortSignal.timeout(TIMEOUT_MS);
      const response = await this.#fetch(url, { method, headers: this.#headers, signal, credentials: 'omit' });
      if (response.status !== BUSY || attempt === MAX_TRIES) return response;
      await this.#wait(BUSY_PAUSE_MS);
    }
  }
}

/** Only small letters, numbers and apostrophes, so nothing in the text is a command of the search. */
function wordsOf(text: string): string {
  return text
    .toLowerCase()
    .replaceAll('’', "'")
    .replaceAll(/[^\p{L}\p{M}\p{N}']+/gu, ' ')
    .trim();
}
