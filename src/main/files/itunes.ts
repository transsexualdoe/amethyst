import { z } from 'zod';
import type { Candidate } from './details';

const ADDRESS = 'https://itunes.apple.com/search';
const FALLBACK_COUNTRY = 'US';
const TIMEOUT_MS = 15_000;
/** Enough for all the songs of nearly every album. */
const MAX_RESULTS = 50;

const name = z.string().trim().min(1).max(1_000);
const songSchema = z.object({
  trackName: name,
  artistName: name,
  collectionName: name.optional().catch(undefined),
  collectionArtistName: name.optional().catch(undefined),
  primaryGenreName: name.optional().catch(undefined),
  trackTimeMillis: z.number().positive(),
  trackNumber: z.number().optional().catch(undefined),
  discNumber: z.number().optional().catch(undefined),
  releaseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/).optional().catch(undefined),
  artworkUrl100: z
    .url({ protocol: /^https$/, hostname: /\.mzstatic\.com$/ })
    .max(2_000)
    .optional()
    .catch(undefined),
});
const answerSchema = z.object({ results: z.array(z.unknown()) });

interface ItunesOptions {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** Two letters. Apple has a catalogue for each country. */
  country: string;
}

/** Apple's public song search, which needs neither a key nor an account. */
export class ItunesSearch {
  readonly #fetch: ItunesOptions['fetch'];
  #country: string;

  constructor({ fetch, country }: ItunesOptions) {
    this.#fetch = fetch;
    this.#country = country || FALLBACK_COUNTRY;
  }

  async search(term: string): Promise<Candidate[]> {
    let response = await this.#ask(term);
    if (response.status === 400 && this.#country !== FALLBACK_COUNTRY) {
      this.#country = FALLBACK_COUNTRY;
      response = await this.#ask(term);
    }
    // Asking the same again would not help.
    if (response.status === 400) return [];
    if (!response.ok) throw new Error(`Apple's search answered with ${response.status}`);
    const { results } = answerSchema.parse(await response.json());
    return results.flatMap((result) => {
      const song = songSchema.safeParse(result);
      return song.success ? [candidateOf(song.data)] : [];
    });
  }

  #ask(term: string): Promise<Response> {
    const url = new URL(ADDRESS);
    const parameters = {
      term,
      country: this.#country,
      lang: 'en_us',
      media: 'music',
      entity: 'song',
      limit: String(MAX_RESULTS),
    };
    for (const [key, value] of Object.entries(parameters)) url.searchParams.set(key, value);
    return this.#fetch(url.href, { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' });
  }
}

function candidateOf(song: z.infer<typeof songSchema>): Candidate {
  const optional = {
    album: song.collectionName,
    albumArtist: song.collectionArtistName,
    genre: song.primaryGenreName,
    trackNumber: song.trackNumber,
    discNumber: song.discNumber,
    releaseDate: song.releaseDate?.slice(0, 10),
    artworkUrl: song.artworkUrl100?.replace(/\/\d+x\d+(\w*\.\w+)$/, '/{w}x{h}$1'),
  };
  return {
    title: song.trackName,
    artist: song.artistName,
    durationMs: song.trackTimeMillis,
    ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
  };
}
