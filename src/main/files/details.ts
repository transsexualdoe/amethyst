import { basename, dirname, extname } from 'node:path';
import { isIncomplete, isUnknown } from '@shared/files';
import type { Track } from '@shared/track';
import { albumIdOf } from './read-song';
import { dividedName, tidyArtist, tidyName } from './tidy-name';

export { isIncomplete };

/** A song in Apple's catalogue that may be the one in the file. */
export interface Candidate {
  title: string;
  artist: string;
  album?: string;
  albumArtist?: string;
  genre?: string;
  durationMs: number;
  trackNumber?: number;
  discNumber?: number;
  releaseDate?: string;
  /** With `{w}` and `{h}` for the size. */
  artworkUrl?: string;
}

/** What a file does not say about itself. Nothing that it does say is in here. */
export type Details = Partial<Omit<Candidate, 'durationMs'>>;

/** What the song may be called and who it may be by, judging from its tags and file name. */
interface Clue {
  title: string;
  artist?: string;
}

/** Copies of one recording differ this much in length at most. */
const SAME_LENGTH_MS = 3_000;
/** The limit when little else speaks for a song. */
const STRICT_LENGTH_MS = 2_000;
const SAME_ALBUM_LENGTH_MS = 10_000;
/** With nothing but a title to go by, only the best known songs of that name count. */
const WELL_KNOWN_ARTISTS = 3;
const PARENT_FOLDERS = 3;
const MAX_TERM = 200;

/** Words in brackets that say nothing about which recording it is. */
const NOISE =
  /[([](?=[^)\]]*\b(official|lyrics?|audio|video|visuali[sz]er|hd|hq|4k|explicit|clean|feat|ft|featuring|remaster(ed)?|\d{4} remaster|\d{3} ?kbps)\b)[^)\]]*[)\]]/gi;
/** What download tools add: the ID of a video on YouTube, or of a song on SoundCloud. */
const DOWNLOAD_ID = /\[([\w-]{11}|\d{5,})\]\s*$/;
const REMASTER = /\s+-\s+(\d{4}\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?\s*$/i;
const GUEST = /\s+(feat\.?|ft\.?|featuring)\s.+$/i;
const EDITION = /[([][^)\]]*\b(edition|version|deluxe|remaster(ed)?|expanded|anniversary|bonus|explicit)\b[^)\]]*[)\]]/gi;
const RELEASE_TYPE = /\s+-\s+(ep|single)\s*$/i;

/** The song without the ornaments in its tags, which nobody would find it by. */
export function tidied(track: Track): Track {
  const { title, artist, album } = track;
  const own = isUnknown(artist) ? undefined : dividedName(title)?.title;
  return { ...track, title: tidyName(own ?? title), artist: tidyArtist(artist), album: tidyArtist(album) };
}

/** The words to search for. */
export function searchTerm(track: Track, path: string): string {
  return searchTerms(track, path)[0]!;
}

/** The best words to search for, then others to try when those find nothing. */
export function searchTerms(track: Track, path: string): string[] {
  const [clue] = cluesOf(track, path);
  const { title, artist } = clue!;
  const song = [artist, plainTitle(title)];
  const album = isUnknown(track.album) ? undefined : plainAlbum(track.album);
  // The songs of one album share a question, and so its answer.
  const withAlbum = album && (isUnknown(track.artist) ? [plainTitle(title), album] : [track.artist, album]);
  return [...(withAlbum ? [withAlbum] : []), song].map((words) =>
    words
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .slice(0, MAX_TERM)
      .trim(),
  );
}

/** What the catalogue adds to a file, or `null` when none of its songs is surely the same. */
export function findDetails(track: Track, path: string, hits: readonly Candidate[]): Details | null {
  const hasArtist = !isUnknown(track.artist);
  const hasAlbum = !isUnknown(track.album);
  const song = findSong(track, path, hits);
  const hit = song ?? (hasArtist && hasAlbum ? hits.find((it) => isSameArtist(it.artist, track.artist) && isOnAlbum(it, track)) : undefined);
  if (!hit) return null;

  const fits = song !== undefined && isNear(hit, track, SAME_LENGTH_MS);
  /** Whether the file is from this very album, and not another one with the same song. */
  const isAlbumRight = hasAlbum ? isOnAlbum(hit, track) : fits;
  const wanted: Details = {
    ...(song && isNamedByFile(track, path) && hit.title !== track.title && { title: hit.title }),
    ...(!hasArtist && { artist: hit.artist }),
    ...(!hasAlbum && fits && { album: hit.album, albumArtist: hit.albumArtist }),
    ...(!track.genre && { genre: hit.genre }),
    ...(!track.releaseDate && (fits || isAlbumRight) && { releaseDate: hit.releaseDate }),
    ...(song && isAlbumRight && track.trackNumber === undefined && { trackNumber: hit.trackNumber, discNumber: hit.discNumber }),
    ...(!track.artwork && isAlbumRight && { artworkUrl: hit.artworkUrl }),
  };
  const details = Object.fromEntries(Object.entries(wanted).filter(([, value]) => value !== undefined)) as Details;
  return Object.keys(details).length > 0 ? details : null;
}

/** Adds what a song does not say itself. It is the very same song when there is nothing to add. */
export function withDetails(track: Track, details: Details, path: string): Track {
  const { title, artist, album, albumArtist, artworkUrl, ...others } = details;
  const added: Partial<Track> = {};
  if (title && title !== track.title && isNamedByFile(track, path)) added.title = title;
  if (artist && isUnknown(track.artist)) added.artist = artist;
  if (album && isUnknown(track.album)) {
    const owner = albumArtist ?? track.albumArtist;
    added.album = album;
    if (owner) added.albumArtist = owner;
    added.libraryAlbumId = albumIdOf(album, owner ?? added.artist ?? track.artist, path);
  }
  for (const key of ['genre', 'releaseDate', 'trackNumber', 'discNumber'] as const) {
    if (others[key] !== undefined && track[key] === undefined) Object.assign(added, { [key]: others[key] });
  }
  if (artworkUrl && !track.artwork) added.artwork = { url: artworkUrl };
  return Object.keys(added).length > 0 ? { ...track, ...added } : track;
}

function findSong(track: Track, path: string, hits: readonly Candidate[]): Candidate | undefined {
  /** The best copy of a song: from the same album, of the same length, and not from a compilation. */
  const best = (copies: readonly Candidate[]) => {
    const score = (hit: Candidate) =>
      (isOnAlbum(hit, track) ? 4 : 0) +
      (isNear(hit, track, SAME_LENGTH_MS) ? 2 : 0) +
      (hit.albumArtist === 'Various Artists' ? 0 : 1);
    return [...copies].sort((a, b) => score(b) - score(a))[0];
  };

  for (const { title, artist } of cluesOf(track, path)) {
    const named = hits.filter((hit) => isSameTitle(hit.title, title));
    const by = (name: string) => best(named.filter((hit) => isSameArtist(hit.artist, name)));
    if (artist !== undefined) {
      const found = by(artist);
      if (found) return found;
      continue;
    }
    const folders = foldersOf(path);
    const isWellKnown = new Set([...new Set(named.map((hit) => normal(hit.artist)))].slice(0, WELL_KNOWN_ARTISTS));
    const likely =
      named.find((hit) => folders.some((folder) => isSameArtist(hit.artist, folder))) ??
      named.find((hit) => isOnAlbum(hit, track) && isNear(hit, track, SAME_ALBUM_LENGTH_MS)) ??
      named.find((hit) => isWellKnown.has(normal(hit.artist)) && isNear(hit, track, STRICT_LENGTH_MS));
    if (likely) return by(likely.artist);
  }
  return undefined;
}

function cluesOf(track: Track, path: string): Clue[] {
  const { title } = track;
  const parts = partsOf(title);
  const first = parts[0]!;
  const last = parts.at(-1)!;
  const isNamed = isNamedByFile(track, path);
  if (!isUnknown(track.artist)) {
    const { artist } = track;
    if (!isNamed) return [{ title, artist }];
    return parts.length > 1 ? [{ title: last, artist }, { title: first, artist }] : [{ title: first, artist }];
  }
  if (parts.length > 1) return [{ title: last, artist: first }, { title: first, artist: last }, { title }];
  if (isNamed) return [{ title: first }];
  // The title is known, so the rest of a file name such as “Artist - Title” is the artist.
  const names = partsOf(basename(path, extname(path)));
  const others = names.filter((name) => !isSameTitle(name, title));
  const isInName = names.length > 1 && others.length < names.length;
  return [...(isInName ? others.map((artist) => ({ title, artist })) : []), { title }];
}

/** Takes “01 - Artist - Title (Official Video)” apart. */
export function partsOf(name: string): string[] {
  const text = tidyName(name)
    .replace(DOWNLOAD_ID, '')
    .replaceAll('_', ' ')
    .replaceAll(/[–—]/g, '-')
    .replace(NOISE, '')
    .trim()
    .replace(/^(\d{1,2}-\d{2}\s+|\d{1,3}[.)]\s*(?=\D)|0\d\s+(?=[^-\s]))/, '');
  const parts = text.split(/\s+-\s+/).map((part) => part.replaceAll(/\s+/g, ' ').trim());
  const words = parts.filter((part) => part !== '' && !/^\d{1,3}$/.test(part));
  return words.length > 0 ? words : [text || name];
}

function isNamedByFile({ title }: Track, path: string): boolean {
  const name = basename(path, extname(path)).trim();
  return title === name || title === tidyName(name);
}

/** The names of the folders around a file, which are often those of its artist. */
function foldersOf(path: string): string[] {
  const folders: string[] = [];
  let folder = dirname(path);
  for (let level = 0; level < PARENT_FOLDERS; level += 1) {
    const name = basename(folder);
    if (name) folders.push(name, ...partsOf(name));
    folder = dirname(folder);
  }
  return folders;
}

function isNear(hit: Candidate, track: Track, limitMs: number): boolean {
  return Math.abs(hit.durationMs - track.durationMs) <= limitMs;
}

function isOnAlbum(hit: Candidate, track: Track): boolean {
  return !isUnknown(track.album) && hit.album !== undefined && isSameAlbum(hit.album, track.album);
}

/** Whether two names mean the same album, in whatever edition. */
export function isSameAlbum(a: string, b: string): boolean {
  return normal(plainAlbum(a)) === normal(plainAlbum(b));
}

function isSameTitle(a: string, b: string): boolean {
  return normal(plainTitle(a)) === normal(plainTitle(b));
}

/** Also true when only one of them names the guests. */
export function isSameArtist(a: string, b: string): boolean {
  const names = new Set(artistsIn(a));
  return artistsIn(b).some((name) => names.has(name));
}

export function artistsIn(text: string): string[] {
  const names = [text, ...text.split(/\s*[,;/&]\s*|\s+(?:and|x|vs\.?|with|feat\.?|ft\.?|featuring)\s+/i)];
  return names.map((name) => normal(name).replace(/^the /, '')).filter(Boolean);
}

export function plainTitle(title: string): string {
  const plain = title.replace(NOISE, '').replace(REMASTER, '').replace(GUEST, '').trim();
  return plain || title;
}

/** The title without anything in brackets, ready to compare. */
export function bareTitle(title: string): string {
  return normal(withoutBrackets(title));
}

export function withoutBrackets(title: string): string {
  return title.replaceAll(/[([][^)\]]*[)\]]/g, '').trim() || title;
}

function plainAlbum(album: string): string {
  return album.replace(EDITION, '').replace(RELEASE_TYPE, '').trim() || album;
}

/** Makes texts equal that differ only in case, accents or punctuation. */
export function normal(text: string): string {
  const plain = text
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll(/[\p{M}'’`]/gu, '')
    .replaceAll('&', ' and ')
    .replaceAll(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return plain || text.trim().toLowerCase();
}
