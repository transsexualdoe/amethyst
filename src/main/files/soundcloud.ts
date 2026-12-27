import { basename, extname } from 'node:path';
import { z } from 'zod';
import { isSameArtist, normal, partsOf } from './details';
import { tidyArtist } from './tidy-name';

const ADDRESS = 'https://soundcloud.com/oembed';
const TIMEOUT_MS = 15_000;
/** Gone, or not to be shown elsewhere. Asking the same again would not help. */
const NOT_THERE = new Set([400, 401, 403, 404]);
/** Shorter numbers in brackets are more likely years. */
const ID = /\[(\d{5,})\]$/;

/** A song on SoundCloud, as its page describes it. */
export interface SoundCloudSong {
  title: string;
  uploader: string;
  artworkUrl?: string;
}

const text = z.string().trim().min(1).max(1_000);
const answerSchema = z.object({
  title: text,
  author_name: text,
  // Songs without a cover come with a grey picture, which is kept elsewhere.
  thumbnail_url: z
    .url({ protocol: /^https$/, hostname: /\.sndcdn\.com$/ })
    .regex(/\/(artworks|avatars)-/)
    .max(2_000)
    .optional()
    .catch(undefined),
});

/** The number of a song on SoundCloud, which download tools put at the end of the file name. */
export function soundCloudId(path: string): string | undefined {
  return ID.exec(stemOf(path))?.[1];
}

/** What the name of a download says, without asking anyone. */
export function songFromName(path: string): SoundCloudSong | null {
  const stem = stemOf(path);
  if (!ID.test(stem)) return null;
  const [uploader, ...rest] = stem.replace(ID, '').trim().split(' - ');
  const title = rest.join(' - ').trim();
  return title && uploader?.trim() ? { title, uploader: uploader.trim() } : null;
}

/** Many uploads are named “Artist - Title” by someone else. Otherwise the uploader is the artist. */
export function nameFrom(title: string, uploader: string): { title: string; artist: string } {
  const parts = partsOf(title);
  const artist = tidyArtist(uploader);
  if (parts.length === 1) return { title: parts[0]!, artist };
  const [first, ...rest] = parts;
  const last = parts.at(-1)!;
  if (isSameArtist(last, uploader) && !isSameArtist(first!, uploader)) {
    return { title: parts.slice(0, -1).join(' - '), artist: last };
  }
  return { title: rest.join(' - '), artist: first! };
}

/** Other sites number their songs too, so the answer has to fit the name of the file. */
export function isSameUpload(path: string, { title, uploader }: SoundCloudSong): boolean {
  const name = ` ${normal(stemOf(path))} `;
  const words = normal(title).split(' ');
  const known = words.filter((word) => name.includes(` ${word} `));
  return known.length * 2 >= words.length || name.startsWith(` ${normal(uploader)} `);
}

/** SoundCloud's public service for showing a song on another page. It needs neither a key nor an account. */
export class SoundCloud {
  readonly #fetch: (url: string, init?: RequestInit) => Promise<Response>;

  constructor({ fetch }: { fetch: (url: string, init?: RequestInit) => Promise<Response> }) {
    this.#fetch = fetch;
  }

  /** `null` when there is no such song any more. */
  async find(id: string): Promise<SoundCloudSong | null> {
    const url = new URL(ADDRESS);
    url.searchParams.set('format', 'json');
    url.searchParams.set('url', `https://api.soundcloud.com/tracks/${id}`);
    const response = await this.#fetch(url.href, { signal: AbortSignal.timeout(TIMEOUT_MS), credentials: 'omit' });
    if (NOT_THERE.has(response.status)) return null;
    if (!response.ok) throw new Error(`SoundCloud answered with ${response.status}`);
    const answer = answerSchema.safeParse(await response.json());
    // A song without a name stays without one, however often it is asked for.
    if (!answer.success) return null;
    const { title, author_name: uploader, thumbnail_url: artworkUrl } = answer.data;
    const ending = ` by ${uploader}`;
    return {
      title: title.endsWith(ending) ? title.slice(0, -ending.length).trim() || title : title,
      uploader,
      ...(artworkUrl && { artworkUrl }),
    };
  }
}

function stemOf(path: string): string {
  return basename(path, extname(path)).trim();
}
