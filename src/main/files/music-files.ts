import { readdir, stat } from 'node:fs/promises';
import { basename, extname, join, resolve, sep } from 'node:path';
import { FILES_SCHEME, type FilesReport, isUnknown, type Lookup } from '@shared/files';
import { isSameTrack, type Track } from '@shared/track';
import { z } from 'zod';
import { trackSchema } from '../schemas';
import { JsonFile } from '../storage/json-file';
import { type Details, isIncomplete, withDetails } from './details';
import { isSong } from './formats';
import { LibraryIndex, type LibraryMatch, librarySongSchema } from './itunes-library';
import { albumIdOf, idOf, pathKey, type SongReading } from './read-song';
import { isSameUpload, nameFrom, songFromName, soundCloudId, type SoundCloudSong } from './soundcloud';
import { dividedName, tidyName } from './tidy-name';

/** Where a song is, and where its cover is: inside the song, in a picture beside it, or nowhere. */
export interface SongFile {
  path: string;
  cover: 'inside' | (string & {}) | null;
}

/** The song as its file describes it, and which version of the file that was. */
export interface SongToLookUp {
  track: Track;
  path: string;
  size: number;
  mtimeMs: number;
}

const detailsSchema = z.object({
  title: z.string().optional(),
  artist: z.string().optional(),
  album: z.string().optional(),
  albumArtist: z.string().optional(),
  genre: z.string().optional(),
  trackNumber: z.number().optional(),
  discNumber: z.number().optional(),
  releaseDate: z.string().optional(),
  artworkUrl: z.string().optional(),
}) satisfies z.ZodType<Details>;

const uploadSchema = z.object({
  title: z.string(),
  uploader: z.string(),
  artworkUrl: z.string().optional(),
}) satisfies z.ZodType<SoundCloudSong>;

/** The library exported from iTunes that the listener chose. */
export const savedLibrarySchema = z.object({ name: z.string(), songs: z.array(librarySongSchema) }).nullable();
export type SavedLibrary = z.infer<typeof savedLibrarySchema>;

const entrySchema = z.object({
  path: z.string(),
  size: z.number(),
  mtimeMs: z.number(),
  hasPicture: z.boolean(),
  cover: z.string().nullable(),
  /** Only what the file itself says. */
  track: trackSchema,
  /** The `READER_VERSION` that read it. */
  reader: z.number().optional(),
  /** What came of looking for the rest; missing until that was done. */
  lookup: z
    .discriminatedUnion('state', [
      z.object({ state: z.literal('found'), details: detailsSchema }),
      z.object({ state: z.literal('nothing'), at: z.number(), version: z.number().optional() }),
      z.object({ state: z.literal('declined') }),
    ])
    .optional(),
  /** The same for SoundCloud, where many downloads come from. */
  upload: z
    .discriminatedUnion('state', [
      z.object({ state: z.literal('found'), song: uploadSchema }),
      z.object({ state: z.literal('nothing'), at: z.number() }),
    ])
    .optional(),
  /** The same for MusicBrainz, which is only asked for covers that nobody else has. */
  archive: z
    .discriminatedUnion('state', [
      z.object({ state: z.literal('found'), artworkUrl: z.string() }),
      z.object({ state: z.literal('nothing'), at: z.number() }),
    ])
    .optional(),
});
const indexSchema = z.object({ folders: z.array(z.string()), songs: z.array(entrySchema) });
type Entry = z.infer<typeof entrySchema>;
type Index = z.infer<typeof indexSchema>;

interface FoundSong {
  path: string;
  size: number;
  mtimeMs: number;
  picture: { path: string; mtimeMs: number } | null;
}

interface MusicFilesOptions {
  onChange: (report: FilesReport) => void;
  read: (path: string) => Promise<SongReading>;
}

const READERS = 4;
const PROGRESS_EVERY_MS = 200;
/** Goes up when files are read in a better way, so that those without a length are read again. */
const READER_VERSION = 1;
/** Goes up when songs are looked up in a better way, so that those nobody knew get another chance. */
const LOOKUP_VERSION = 3;
/** Songs that nobody knew may have come out since. */
const ASK_AGAIN_AFTER_MS = 30 * 24 * 60 * 60_000;
/** Details come in one by one, and the whole list is written each time. */
const SAVE_EVERY_MS = 30_000;
const COVER = /^(cover|folder|front|album)\.(jpe?g|png)$/i;

/** The music in the folders the listener chose. It is remembered, so that the next start is quick. */
export class MusicFiles {
  readonly #file: JsonFile<Index>;
  readonly #options: MusicFilesOptions;
  #folders: string[];
  #missing = new Set<string>();
  /** By the ID in a song's address. */
  #songs: Map<string, Entry>;
  #progress: FilesReport['scan'] = null;
  #scanning: Promise<void> | null = null;
  /** Set when folders changed during a scan, which then starts over. */
  #isOutdated = false;
  #isLookingUp = false;
  #library: { name: string; songs: number; index: LibraryIndex } | null = null;
  /** What the library says about each song, by ID. */
  #matches = new Map<string, LibraryMatch>();
  readonly #names = new WeakMap<Track, Track>();
  #saveTimer: NodeJS.Timeout | undefined;

  private constructor(file: JsonFile<Index>, index: Index, options: MusicFilesOptions) {
    this.#file = file;
    this.#options = options;
    this.#folders = index.folders;
    this.#songs = new Map(index.songs.map((song) => [idOf(song.path), song]));
  }

  static async open(path: string, options: MusicFilesOptions): Promise<MusicFiles> {
    const file = new JsonFile<Index>(path, { schema: indexSchema, fallback: () => ({ folders: [], songs: [] }) });
    return new MusicFiles(file, await file.read(), options);
  }

  get report(): FilesReport {
    return { ...this.#status, tracks: this.#shown([...this.#songs.values()]) };
  }

  find(id: string): SongFile | undefined {
    return this.#songs.get(id);
  }

  async addFolder(path: string): Promise<void> {
    const folder = resolve(path);
    if (!this.#folders.some((known) => isInside(folder, known))) {
      this.#folders = [...this.#folders.filter((known) => !isInside(known, folder)), folder];
    }
    await this.scan();
  }

  async removeFolder(path: string): Promise<void> {
    this.#folders = this.#folders.filter((folder) => folder !== path);
    await this.scan();
  }

  /** Looks for new, changed and deleted songs. */
  scan(): Promise<void> {
    this.#isOutdated = true;
    this.#scanning ??= this.#scanAll().finally(() => {
      this.#scanning = null;
    });
    return this.#scanning;
  }

  /** Whether songs that lack details count as waiting for them. */
  setLookingUp(isLookingUp: boolean): void {
    this.#isLookingUp = isLookingUp;
    this.#options.onChange(this.#status);
  }

  /** A song whose details should be looked up; first those without an artist, then those without a cover. */
  nextToLookUp(): SongToLookUp | undefined {
    let next: SongToLookUp | undefined;
    let hasCover = true;
    for (const song of this.#songs.values()) {
      if (!this.#isWaiting(song)) continue;
      const { path, size, mtimeMs } = song;
      const track = this.#known(song);
      if (isUnknown(track.artist)) return { track, path, size, mtimeMs };
      const mayHaveCover = track.artwork !== undefined || isWaitingForUpload(song);
      if (next && (mayHaveCover || !hasCover)) continue;
      next = { track, path, size, mtimeMs };
      hasCover = mayHaveCover;
    }
    return next;
  }

  /** The newest song whose cover may be on SoundCloud, and its number there. */
  nextUpload(): (SongToLookUp & { uploadId: string }) | undefined {
    let newest: { song: Entry; date: string } | undefined;
    for (const [id, song] of this.#songs) {
      if (!isWaitingForUpload(song)) continue;
      const date = this.#matches.get(id)?.dateAdded ?? song.track.dateAdded ?? '';
      if (!newest || date > newest.date) newest = { song, date };
    }
    if (!newest) return undefined;
    const { track, path, size, mtimeMs } = newest.song;
    return { track, path, size, mtimeMs, uploadId: soundCloudId(path)! };
  }

  saveUpload(song: SongToLookUp, upload: SoundCloudSong | null): void {
    const entry = this.#unchanged(song);
    if (!entry || !isWaitingForUpload(entry)) return;
    entry.upload =
      upload && isSameUpload(entry.path, upload) ? { state: 'found', song: upload } : { state: 'nothing', at: Date.now() };
    this.#hasNews(entry);
  }

  /** A song without a cover, after everyone else was asked. */
  nextWithoutCover(): SongToLookUp | undefined {
    for (const song of this.#songs.values()) {
      const { path, size, mtimeMs } = song;
      if (this.#isWaitingForCover(song)) return { track: this.#filled(song), path, size, mtimeMs };
    }
    return undefined;
  }

  saveCover(song: SongToLookUp, artworkUrl: string | null): void {
    const entry = this.#unchanged(song);
    if (!entry || !this.#isWaitingForCover(entry)) return;
    entry.archive = artworkUrl ? { state: 'found', artworkUrl } : { state: 'nothing', at: Date.now() };
    this.#hasNews(entry);
  }

  /** Uses the dates and details of a library from iTunes, or stops doing so. At a start it is the one from before. */
  setLibrary(library: SavedLibrary, { isNew = true }: { isNew?: boolean } = {}): void {
    this.#library = library && { name: library.name, songs: library.songs.length, index: new LibraryIndex(library.songs) };
    this.#match();
    if (isNew) {
      // There may be better words to search for now.
      for (const [id, song] of this.#songs) {
        if (!this.#matches.has(id)) continue;
        if (song.lookup?.state === 'nothing') song.lookup = undefined;
        if (song.archive?.state === 'nothing') song.archive = undefined;
      }
      this.#save();
    }
    this.#options.onChange(this.report);
  }

  /** Keeps what was found, or that there was nothing. The file itself stays as it is. */
  saveDetails(song: SongToLookUp, details: Details | null): void {
    const entry = this.#unchanged(song);
    // In the meantime the listener may have declined.
    if (!entry || !this.#isWaiting(entry)) return;
    entry.lookup = details ? { state: 'found', details } : { state: 'nothing', at: Date.now(), version: LOOKUP_VERSION };
    this.#hasNews(entry);
  }

  setLookup(trackId: string, lookup: Lookup): void {
    const song = this.#songs.get(trackId.replace(/^file:/, ''));
    if (!song) return;
    song.lookup = lookup === 'decline' ? { state: 'declined' } : undefined;
    song.upload = undefined;
    song.archive = undefined;
    this.#hasNews(song);
  }

  async settled(): Promise<void> {
    if (this.#saveTimer) this.#save();
    await this.#file.settled();
  }

  get #status(): FilesReport {
    const folders = this.#folders.map((path) => ({ path, isMissing: this.#missing.has(path) }));
    const lookingUp = this.#isLookingUp ? [...this.#songs.values()].filter((song) => this.#isWaitingForAnything(song)).length : 0;
    const library = this.#library && { name: this.#library.name, songs: this.#library.songs, matched: this.#matches.size };
    return { folders, scan: this.#progress, lookingUp, library };
  }

  /** The songs as the page sees them: with what was found, and beside the rest of their album. */
  #shown(songs: Entry[]): Track[] {
    const tagged = new Set([...this.#songs.values()].map(({ track }) => track.libraryAlbumId));
    return songs.map((song) => {
      const { track, path, upload, archive } = song;
      let filled = this.#filled(song);
      if (archive?.state === 'found') filled = withDetails(filled, { artworkUrl: archive.artworkUrl }, path);
      // The picture of the uploader is better than none.
      if (upload?.state === 'found') filled = withDetails(filled, { artworkUrl: upload.song.artworkUrl }, path);
      const isFound = !isSameTrack(filled, this.#named(song));
      // Albums without an album artist in their tags belong to their folder.
      const inFolder = isUnknown(track.album) && filled.album && albumIdOf(filled.album, undefined, path);
      const libraryAlbumId = inFolder && tagged.has(inFolder) ? inFolder : filled.libraryAlbumId;
      const { dateAdded = track.dateAdded } = this.#matches.get(idOf(path)) ?? {};
      return {
        ...filled,
        ...(dateAdded && { dateAdded }),
        ...(libraryAlbumId && { libraryAlbumId }),
        ...(isFound && { hasFoundDetails: true }),
      };
    });
  }

  /** The song with what Apple knows as well. */
  #filled(song: Entry): Track {
    const known = this.#known(song);
    return song.lookup?.state === 'found' ? withDetails(known, song.lookup.details, song.path) : known;
  }

  /** The song with all that is known of it before asking Apple. */
  #known(song: Entry): Track {
    const { track, path, lookup, upload } = song;
    if (lookup?.state === 'declined') return this.#named(song);
    let known = withDetails(track, this.#matches.get(idOf(path))?.details ?? {}, path);
    if (upload?.state === 'found') {
      const { title, uploader, artworkUrl } = upload.song;
      const hasCover = artworkUrl?.includes('/artworks-');
      known = withDetails(known, { ...nameFrom(title, uploader), ...(hasCover && { artworkUrl }) }, path);
    }
    // Only a new object when something was added, which tells found details from the file's own.
    const named = this.#named(song);
    return known === track ? named : withDetails(known, { title: named.title, artist: named.artist }, path);
  }

  /** The song by itself. Names can hold ornaments, and those of downloads the uploader, the title and a number. */
  #named(song: Entry): Track {
    const { track, path } = song;
    const known = this.#names.get(track);
    if (known) return known;
    const upload = songFromName(path);
    const name = basename(path, extname(path));
    const own = upload ? nameFrom(upload.title, upload.uploader) : (dividedName(name) ?? { title: tidyName(name) });
    const named = withDetails(track, own, path);
    this.#names.set(track, named);
    return named;
  }

  #match(): void {
    this.#matches = new Map();
    const { index } = this.#library ?? {};
    if (!index) return;
    for (const [id, { track, path }] of this.#songs) {
      const match = index.find(track, path);
      if (match) this.#matches.set(id, match);
    }
  }

  #isWaiting(song: Entry): boolean {
    const { lookup } = song;
    if (lookup?.state === 'found' || lookup?.state === 'declined') return false;
    if (lookup && lookup.version === LOOKUP_VERSION && isRecent(lookup.at)) return false;
    return isIncomplete(this.#known(song));
  }

  #isWaitingForCover(song: Entry): boolean {
    const { archive, lookup } = song;
    if (lookup?.state === 'declined' || archive?.state === 'found' || (archive && isRecent(archive.at))) return false;
    if (isWaitingForUpload(song) || this.#isWaiting(song)) return false;
    const { artwork, artist } = this.#filled(song);
    return !artwork && !isUnknown(artist);
  }

  #isWaitingForAnything(song: Entry): boolean {
    return isWaitingForUpload(song) || this.#isWaiting(song) || this.#isWaitingForCover(song);
  }

  /** The song in the list, unless its file has changed since. */
  #unchanged({ path, size, mtimeMs }: SongToLookUp): Entry | undefined {
    const song = this.#songs.get(idOf(path));
    return song?.size === size && song.mtimeMs === mtimeMs ? song : undefined;
  }

  async #scanAll(): Promise<void> {
    let hasChanged = false;
    while (this.#isOutdated) {
      this.#isOutdated = false;
      hasChanged = (await this.#scanOnce()) || hasChanged;
    }
    this.#progress = null;
    this.#options.onChange(hasChanged ? this.report : this.#status);
    // Not waited for: quitting does that, and a full disk only costs time at the next start.
    this.#save();
  }

  /** Entries are changed in place, because a scan may be under way that keeps them. */
  #hasNews(song: Entry): void {
    this.#options.onChange({ ...this.#status, changed: this.#shown([song]) });
    this.#saveTimer ??= setTimeout(() => this.#save(), SAVE_EVERY_MS);
  }

  #save(): void {
    clearTimeout(this.#saveTimer);
    this.#saveTimer = undefined;
    this.#file
      .write({ folders: this.#folders, songs: [...this.#songs.values()] })
      .catch((error: unknown) => console.warn('The list of music files could not be saved:', error));
  }

  /** Says whether the songs are different from before. */
  async #scanOnce(): Promise<boolean> {
    const folders = this.#folders;
    this.#report(0, 0);
    const found: FoundSong[] = [];
    const unreadable: string[] = [];
    for (const folder of folders) await walk(folder, found, unreadable);
    if (this.#isOutdated) return false;
    this.#missing = new Set(folders.filter((folder) => unreadable.includes(folder)));

    // A drive that is not connected right now keeps its songs.
    const kept = [...this.#songs.values()].filter(({ path }) => unreadable.some((folder) => isInside(path, folder)));
    const next = new Map(kept.map((song) => [idOf(song.path), song]));
    const isKnown = ({ path, size, mtimeMs }: FoundSong) => {
      const known = this.#songs.get(idOf(path));
      const isUnchanged = known?.size === size && known.mtimeMs === mtimeMs;
      return isUnchanged && (known.track.durationMs > 0 || known.reader === READER_VERSION) ? known : undefined;
    };
    const unread = found.filter((song) => !isKnown(song));
    let done = 0;
    let reportedAt = 0;
    const readings = await inParallel(unread, READERS, async ({ path }) => {
      if (this.#isOutdated) return null;
      // It may have been deleted since it was found.
      const reading = await this.#options.read(path).catch(() => null);
      done += 1;
      if (Date.now() - reportedAt >= PROGRESS_EVERY_MS) {
        reportedAt = Date.now();
        this.#report(done, unread.length);
      }
      return reading;
    });
    if (this.#isOutdated) return false;

    const fresh = new Map(unread.map((song, index) => [song, readings[index]]));
    for (const song of found) {
      const id = idOf(song.path);
      const known = isKnown(song);
      const reading = known ?? fresh.get(song);
      if (!reading) continue;
      const { lookup, upload, archive } = this.#songs.get(id) ?? {};
      // A changed file may say more by itself now, but “no” still means no.
      const isStillRight = known || lookup?.state === 'declined';
      next.set(id, {
        ...entryOf(song, reading),
        ...(lookup && isStillRight && { lookup }),
        ...(upload && { upload }),
        ...(archive && isStillRight && { archive }),
      });
    }
    const hasChanged =
      unread.length > 0 ||
      next.size !== this.#songs.size ||
      [...next].some(([id, { track }]) => track.artwork?.url !== this.#songs.get(id)?.track.artwork?.url);
    this.#songs = next;
    this.#match();
    return hasChanged;
  }

  #report(done: number, total: number): void {
    this.#progress = { done, total };
    this.#options.onChange(this.#status);
  }
}

function isWaitingForUpload({ track, path, lookup, upload }: Entry): boolean {
  if (track.artwork || lookup?.state === 'declined') return false;
  if (upload && (upload.state === 'found' || isRecent(upload.at))) return false;
  return soundCloudId(path) !== undefined;
}

function isRecent(at: number): boolean {
  return Date.now() - at < ASK_AGAIN_AFTER_MS;
}

function entryOf({ path, size, mtimeMs, picture }: FoundSong, { track, hasPicture }: SongReading): Entry {
  const { artwork: _old, ...rest } = track;
  const version = hasPicture ? mtimeMs : picture?.mtimeMs;
  // The page fills in `{w}`, as it does for Apple's pictures. A new version makes it forget the old picture.
  const url = `${FILES_SCHEME}://cover/${idOf(path)}?v=${Math.round(version ?? 0)}&size={w}`;
  const withCover: Track = version === undefined ? rest : { ...rest, artwork: { url } };
  return { path, size, mtimeMs, hasPicture, cover: hasPicture ? 'inside' : (picture?.path ?? null), track: withCover, reader: READER_VERSION };
}

async function walk(folder: string, found: FoundSong[], unreadable: string[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    unreadable.push(folder);
    return;
  }
  const pictureName = entries.find((entry) => entry.isFile() && COVER.test(entry.name))?.name;
  const picturePath = pictureName && join(folder, pictureName);
  const pictureStats = picturePath && (await stat(picturePath).catch(() => null));
  const picture = picturePath && pictureStats ? { path: picturePath, mtimeMs: pictureStats.mtimeMs } : null;

  const songs = entries.filter((entry) => entry.isFile() && !entry.name.startsWith('.') && isSong(entry.name));
  const read = songs.map(async ({ name }) => {
    const path = join(folder, name);
    const stats = await stat(path).catch(() => null);
    return stats && { path, size: stats.size, mtimeMs: stats.mtimeMs, picture };
  });
  found.push(...(await Promise.all(read)).filter((song) => song !== null));

  // Links are left out, because they can lead round in circles.
  for (const { name } of entries.filter((entry) => entry.isDirectory() && !/^[.$]/.test(entry.name))) {
    await walk(join(folder, name), found, unreadable);
  }
}

function isInside(path: string, folder: string): boolean {
  const inner = pathKey(path);
  const outer = pathKey(folder);
  return inner === outer || inner.startsWith(outer.endsWith(sep) ? outer : outer + sep);
}

/** Like `Promise.all`, but with only a few at a time. */
async function inParallel<T, R>(items: readonly T[], workers: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await work(items[index]!);
    }
  };
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, worker));
  return results;
}
