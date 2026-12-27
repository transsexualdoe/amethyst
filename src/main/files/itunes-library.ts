import { basename, extname } from 'node:path';
import { isUnknown } from '@shared/files';
import type { Track } from '@shared/track';
import { z } from 'zod';
import { artistsIn, bareTitle, type Details, normal, partsOf, plainTitle } from './details';

const text = z.string().max(4_000);
export const librarySongSchema = z.object({
  title: text,
  artist: text.optional(),
  album: text.optional(),
  albumArtist: text.optional(),
  genre: text.optional(),
  releaseDate: text.optional(),
  trackNumber: z.number().optional(),
  discNumber: z.number().optional(),
  durationMs: z.number(),
  dateAdded: text.optional(),
});

/** One song in the library that iTunes exported. */
export type LibrarySong = z.infer<typeof librarySongSchema>;

/** What the library knows about a file. */
export interface LibraryMatch {
  dateAdded?: string;
  details: Details;
}

/** Copies of one recording differ this much in length at most. */
const SAME_LENGTH_MS = 3_000;
/** The limit when the file does not say who the artist is. */
const STRICT_LENGTH_MS = 1_000;

/** Reads the file that iTunes writes with “Export Library”. Fails when it is something else. */
export function parseItunesLibrary(xml: string): LibrarySong[] {
  const start = xml.indexOf('<key>Tracks</key>');
  if (!xml.includes('<plist') || start < 0) throw new Error('This is not a library exported from iTunes.');
  const end = xml.indexOf('<key>Playlists</key>', start);
  // Each song is a flat list of keys and values. Its texts cannot hold tags, because those are escaped.
  const songs = xml.slice(start, end < 0 ? undefined : end).split('<dict>').slice(2);
  return songs.flatMap((song) => songFrom(song.split('</dict>', 1)[0]!) ?? []);
}

function songFrom(source: string): LibrarySong | null {
  const fields = new Map<string, string>();
  for (const [, key, value] of source.matchAll(/<key>([^<]*)<\/key>\s*<(?:string|integer|date)>([^<]*)</g)) {
    fields.set(unescape(key!), unescape(value!).trim());
  }
  const title = fields.get('Name');
  if (!title) return null;
  const number = (key: string) => {
    const value = Number(fields.get(key));
    return Number.isFinite(value) && value > 0 ? value : undefined;
  };
  const added = Date.parse(fields.get('Date Added') ?? '');
  const optional = {
    artist: fields.get('Artist') || undefined,
    album: fields.get('Album') || undefined,
    albumArtist: fields.get('Album Artist') || undefined,
    genre: fields.get('Genre') || undefined,
    releaseDate: number('Year')?.toString(),
    trackNumber: number('Track Number'),
    discNumber: number('Disc Number'),
    dateAdded: Number.isNaN(added) ? undefined : new Date(added).toISOString(),
  };
  return { title, durationMs: number('Total Time') ?? 0, ...defined(optional) };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescape(source: string): string {
  return source.replaceAll(/&(?:#(\d{1,7})|#x([\da-f]{1,6})|(\w+));/gi, (whole, decimal, hex, name) => {
    if (name) return ENTITIES[name] ?? whole;
    const code = decimal ? Number(decimal) : Number.parseInt(hex, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

interface Known {
  song: LibrarySong;
  /** Without what is in brackets, ready to compare. */
  titles: Set<string>;
  artists: string[];
}

/** Finds the song of a file in the library, which holds no paths for most of them. */
export class LibraryIndex {
  readonly #byTitle = new Map<string, Known[]>();
  /** By whole seconds, because the same recording has nearly the same length. */
  readonly #byLength = new Map<number, Known[]>();

  constructor(songs: readonly LibrarySong[]) {
    for (const song of songs) {
      const known = { song, titles: titlesIn(song.title), artists: song.artist === undefined ? [] : artistsIn(song.artist) };
      for (const title of known.titles) addTo(this.#byTitle, title, known);
      addTo(this.#byLength, Math.floor(song.durationMs / 1_000), known);
    }
  }

  find(track: Track, path: string): LibraryMatch | null {
    if (track.durationMs === 0) return null;
    const name = basename(path, extname(path)).replace(/\s*\[\d{5,}\]$/, '');
    const words = ` ${normal([name, track.title, track.artist, track.albumArtist].join(' '))} `;
    const titles = new Set([...titlesIn(name), ...titlesIn(track.title)]);
    /** The titles with all that sets one recording apart, such as the name of a remix. */
    const exact = new Set([name, track.title].flatMap((title) => endingsOf(title).map((ending) => normal(plainTitle(ending)))));

    let best: { song: LibrarySong; rank: number; difference: number } | undefined;
    for (const { song, titles: known, artists } of this.#candidates(titles, track.durationMs)) {
      const difference = Math.abs(song.durationMs - track.durationMs);
      const isNamed = artists.some((artist) => words.includes(` ${artist} `));
      const isTitle = [...known].some((title) => titles.has(title));
      // Uploads are named in many ways, but one word alone could be about anything.
      const isMentioned = [...known].some((title) => (isNamed || title.includes(' ')) && words.includes(` ${title} `));
      const isSame = (isTitle || isMentioned) && difference <= (isNamed ? SAME_LENGTH_MS : STRICT_LENGTH_MS);
      if (!isSame && !(isTitle && isNamed && exact.has(normal(plainTitle(song.title))))) continue;
      const rank = (isSame ? 2 : 0) + (isNamed ? 1 : 0);
      if (best && (best.rank > rank || (best.rank === rank && best.difference <= difference))) continue;
      best = { song, rank, difference };
    }
    if (!best) return null;
    const { dateAdded, durationMs: _length, title, artist, trackNumber, discNumber, ...rest } = best.song;
    const isOnOther = !isUnknown(track.album) && normal(track.album) !== normal(best.song.album ?? '');
    const place = isOnOther ? {} : defined({ trackNumber, discNumber });
    return {
      ...(dateAdded && { dateAdded }),
      // Without an artist the name is only that of an upload, which the file has too.
      details: { ...(artist && { title, artist }), ...(best.rank >= 2 && { ...rest, ...place }) },
    };
  }

  /** Songs of the same name, and songs of about the same length. */
  #candidates(titles: Set<string>, durationMs: number): Set<Known> {
    const found = [...titles].flatMap((title) => this.#byTitle.get(title) ?? []);
    const last = Math.floor((durationMs + SAME_LENGTH_MS) / 1_000);
    for (let second = Math.floor((durationMs - SAME_LENGTH_MS) / 1_000); second <= last; second += 1) {
      found.push(...(this.#byLength.get(second) ?? []));
    }
    return new Set(found);
  }
}

function addTo<Key>(lists: Map<Key, Known[]>, key: Key, known: Known): void {
  const list = lists.get(key);
  if (list) list.push(known);
  else lists.set(key, [known]);
}

/** “Artist - Title” may be a title, or hold one. */
function endingsOf(name: string): string[] {
  const parts = partsOf(name);
  return parts.map((_part, index) => parts.slice(index).join(' - '));
}

function titlesIn(name: string): Set<string> {
  return new Set(endingsOf(name).map(bareTitle));
}

function defined<T extends object>(values: T): { [Key in keyof T]?: NonNullable<T[Key]> } {
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as never;
}
