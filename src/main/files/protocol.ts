import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';
import { parseFile, selectCover } from 'music-metadata';
import { songType } from './formats';
import type { SongFile } from './music-files';

interface FileRequestOptions {
  find: (id: string) => SongFile | undefined;
  /** The only page that may look inside the answers. */
  origin: string;
  /** Makes a JPEG of at most `size` pixels, or `null` if the picture cannot be read. */
  shrink: (picture: Buffer, size: number) => Buffer | null;
}

const MAX_COVER = 1_200;
/** Smaller pictures are sent as they are. */
const BIG_PICTURE_BYTES = 300_000;

/**
 * Answers `amethyst-files://song/<id>` and `amethyst-files://cover/<id>`. Only
 * songs in the chosen folders have an ID, so no other file can be reached.
 */
export async function answerFileRequest(request: Request, options: FileRequestOptions): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return answer(405);
  const url = new URL(request.url);
  const song = options.find(url.pathname.slice(1));
  if (!song) return answer(404);
  try {
    const response =
      url.host === 'song'
        ? await sendSong(song.path, request)
        : url.host === 'cover'
          ? await sendCover(song, url.searchParams.get('size'), options.shrink)
          : answer(404);
    response.headers.set('Access-Control-Allow-Origin', options.origin);
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return response;
  } catch {
    // The file was moved, or its drive is not connected.
    return answer(404);
  }
}

async function sendSong(path: string, request: Request): Promise<Response> {
  const { size } = await stat(path);
  const part = readRange(request.headers.get('range'), size);
  if (part === 'beyond') return answer(416, { 'Content-Range': `bytes */${size}` });

  const { from, to } = part ?? { from: 0, to: size - 1 };
  const headers = {
    'Content-Type': songType(path),
    'Content-Length': String(to - from + 1),
    'Accept-Ranges': 'bytes',
    ...(part && { 'Content-Range': `bytes ${from}-${to}/${size}` }),
  };
  const isEmpty = request.method === 'HEAD' || size === 0;
  const body = isEmpty ? null : (Readable.toWeb(createReadStream(path, { start: from, end: to })) as ReadableStream);
  return new Response(body, { status: part ? 206 : 200, headers });
}

/** Understands one range, which is all that players ask for. Anything else means the whole file. */
function readRange(header: string | null, size: number): { from: number; to: number } | 'beyond' | null {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!first && !last) return null;
  if (!first) return { from: Math.max(size - Number(last), 0), to: size - 1 };
  const from = Number(first);
  if (from >= size) return 'beyond';
  if (last && Number(last) < from) return null;
  return { from, to: last ? Math.min(Number(last), size - 1) : size - 1 };
}

async function sendCover({ path, cover }: SongFile, wanted: string | null, shrink: FileRequestOptions['shrink']): Promise<Response> {
  if (cover === null) return answer(404);
  const picture = cover === 'inside' ? await pictureInside(path) : { data: await readFile(cover), type: pictureType(cover) };
  if (!picture) return answer(404);
  const size = Math.min(Math.max(Number(wanted) || MAX_COVER, 16), MAX_COVER);
  const small = picture.data.length > BIG_PICTURE_BYTES ? shrink(picture.data, size) : null;
  return new Response(new Uint8Array(small ?? picture.data), {
    headers: {
      'Content-Type': small ? 'image/jpeg' : picture.type,
      // The address changes along with the picture.
      'Cache-Control': 'max-age=31536000, immutable',
    },
  });
}

async function pictureInside(path: string): Promise<{ data: Buffer; type: string } | null> {
  const { common } = await parseFile(path);
  const cover = selectCover(common.picture);
  if (!cover) return null;
  const type = /^image\/(png|jpeg|jpg|webp|gif)$/.test(cover.format) ? cover.format : 'image/jpeg';
  return { data: Buffer.from(cover.data), type };
}

function pictureType(path: string): string {
  return extname(path).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
}

function answer(status: number, headers: Record<string, string> = {}): Response {
  return new Response(null, { status, headers });
}
