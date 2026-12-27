import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { answerFileRequest } from '../../../../src/main/files/protocol';
import type { SongFile } from '../../../../src/main/files/music-files';
import { mp3, PIXEL, put } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

const ORIGIN = 'http://amethyst.localhost';
const SONG = mp3({ title: 'One', picture: PIXEL });
let files: Map<string, SongFile>;
let folder: string;

beforeEach(async () => {
  folder = await tempDir();
  const one = await put(join(folder, 'one.mp3'), SONG);
  const two = await put(join(folder, 'two.flac'), mp3(null));
  const picture = await put(join(folder, 'Cover.png'), PIXEL);
  files = new Map([
    ['aa', { path: one, cover: 'inside' }],
    ['bb', { path: two, cover: picture }],
    ['cc', { path: two, cover: null }],
  ]);
});

const ask = (url: string, init: RequestInit = {}) =>
  answerFileRequest(new Request(`amethyst-files://${url}`, init), {
    find: (id) => files.get(id),
    origin: ORIGIN,
    shrink: (picture, size) => Buffer.from(`${picture.length} at ${size}`),
  });
const range = (value: string) => ask('song/aa', { headers: { range: value } });
const bytes = async (response: Response) => Buffer.from(await response.arrayBuffer());

describe('songs', () => {
  test('are sent whole', async () => {
    const response = await ask('song/aa');
    expect(response.status).toBe(200);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-type': 'audio/mpeg',
      'content-length': String(SONG.length),
      'accept-ranges': 'bytes',
      'access-control-allow-origin': ORIGIN,
      'x-content-type-options': 'nosniff',
    });
    expect((await bytes(response)).equals(SONG)).toBe(true);
    expect((await ask('song/bb')).headers.get('content-type')).toBe('audio/flac');
  });

  test('are sent in parts, which seeking needs', async () => {
    const part = await range('bytes=100-199');
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 100-199/${SONG.length}`);
    expect(part.headers.get('content-length')).toBe('100');
    expect((await bytes(part)).equals(SONG.subarray(100, 200))).toBe(true);
    expect((await bytes(await range('bytes=500-'))).equals(SONG.subarray(500))).toBe(true);
    expect((await bytes(await range('bytes=-50'))).equals(SONG.subarray(-50))).toBe(true);
    expect((await range(`bytes=10-${SONG.length * 2}`)).headers.get('content-length')).toBe(String(SONG.length - 10));
  });

  test('refuse parts that do not exist, and ignore requests that make no sense', async () => {
    const beyond = await range(`bytes=${SONG.length}-`);
    expect(beyond.status).toBe(416);
    expect(beyond.headers.get('content-range')).toBe(`bytes */${SONG.length}`);
    expect((await range('lines=1-2')).status).toBe(200);
    expect((await range('bytes=9-3')).status).toBe(200);
  });

  test('are not found once the file is gone', async () => {
    await rm(join(folder, 'one.mp3'));
    expect((await ask('song/aa')).status).toBe(404);
    expect((await ask('song/aa', { method: 'HEAD' })).status).toBe(404);
  });
});

test.each(['song/zz', 'song/', 'song/../../secret', 'song/C:/Windows/win.ini', 'other/aa', 'cover/zz', 'song/aa/more'])(
  'knows nothing at %s',
  async (url) => expect((await ask(url)).status).toBe(404),
);

test('only reads', async () => {
  expect((await ask('song/aa', { method: 'POST', body: 'x' })).status).toBe(405);
  expect((await bytes(await ask('song/aa', { method: 'HEAD' }))).length).toBe(0);
});

describe('covers', () => {
  test('come from the song or its folder', async () => {
    const inside = await ask('cover/aa?v=1&size=320');
    expect(inside.headers.get('content-type')).toBe('image/png');
    expect((await bytes(inside)).equals(PIXEL)).toBe(true);
    expect((await bytes(await ask('cover/bb?v=1&size=320'))).equals(PIXEL)).toBe(true);
    expect((await ask('cover/cc')).status).toBe(404);
  });

  test('are made smaller when they are big', async () => {
    const big = Buffer.concat([PIXEL, Buffer.alloc(400_000)]);
    files.set('dd', { path: 'unused', cover: await put(join(folder, 'folder.jpg'), big) });
    const response = await ask('cover/dd?v=1&size=320');
    expect(response.headers.get('content-type')).toBe('image/jpeg');
    expect((await bytes(response)).toString()).toBe(`${big.length} at 320`);
    // Nobody may ask for something absurd.
    expect((await bytes(await ask('cover/dd?size=999999'))).toString()).toBe(`${big.length} at 1200`);
    expect((await bytes(await ask('cover/dd?size=x'))).toString()).toBe(`${big.length} at 1200`);
  });
});
