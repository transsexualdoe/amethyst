import { createHash } from 'node:crypto';
import { stat } from 'node:fs/promises';
import { basename, dirname, extname } from 'node:path';
import { songAddress } from '@shared/file-addresses';
import { FILE_ALBUM_PREFIX, UNKNOWN_ARTIST } from '@shared/files';
import type { Track } from '@shared/track';
import { type IAudioMetadata, parseFile } from 'music-metadata';

export interface SongReading {
  track: Track;
  /** Whether a cover is stored inside the file. */
  hasPicture: boolean;
}

/** Reads the tags of a file. One without tags, or with damaged ones, goes by its name. */
export async function readSong(path: string): Promise<SongReading> {
  const [{ birthtimeMs, mtimeMs }, metadata] = await Promise.all([
    stat(path),
    readTags(path).catch(() => null),
  ]);
  const tags = metadata?.common;
  const id = idOf(path);
  const albumTitle = clean(tags?.album);
  const albumArtist = clean(tags?.albumArtist);
  const releaseDate = clean(tags?.date) ?? (tags?.year ? String(tags.year) : undefined);
  const optional = {
    albumArtist,
    genre: clean(tags?.genres?.[0]),
    trackNumber: tags?.trackNumber,
    discNumber: tags?.discNumber,
    releaseDate,
    libraryAlbumId: albumTitle && albumIdOf(albumTitle, albumArtist, path),
  };
  return {
    hasPicture: (tags?.picture?.length ?? 0) > 0,
    track: {
      id: `file:${id}`,
      source: 'file',
      title: clean(tags?.title) ?? basename(path, extname(path)),
      artist: clean(tags?.artist) ?? UNKNOWN_ARTIST,
      album: albumTitle ?? '',
      durationMs: Math.round((metadata?.format.duration ?? 0) * 1_000),
      // When the file came to this PC. Copies can keep an older date of change.
      dateAdded: new Date(birthtimeMs || mtimeMs).toISOString(),
      explicit: false,
      playParams: { file: songAddress(id) },
      ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
    },
  };
}

/** Some files do not say how long they are. Only those are read to the end, which takes longer. */
async function readTags(path: string): Promise<IAudioMetadata> {
  const metadata = await parseFile(path);
  return metadata.format.duration ? metadata : parseFile(path, { duration: true });
}

/** The same path always gives the same ID, so playlists still work after reading everything again. */
export function idOf(path: string): string {
  return hash(pathKey(path));
}

/** Windows does not tell upper and lower case apart in paths. */
export function pathKey(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

export function albumIdOf(album: string, albumArtist: string | undefined, path: string): string {
  const owner = albumArtist?.toLowerCase() ?? `\0${pathKey(dirname(path))}`;
  return FILE_ALBUM_PREFIX + hash(`${owner}\0${album.toLowerCase()}`);
}

function clean(text: string | undefined): string | undefined {
  return text?.trim().slice(0, 1_000) || undefined;
}

function hash(text: string): string {
  return createHash('sha256').update(text).digest('hex').slice(0, 24);
}
