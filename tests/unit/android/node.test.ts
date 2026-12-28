import { createHash as realHash } from 'crypto';
import posix from 'path/posix';
import { beforeEach, describe, expect, test } from 'vitest';
import { connectDevice } from '../../../src/android/device';
import { Host } from '../../../src/android/host';
import { createHash } from '../../../src/android/node/crypto';
import { open, readdir, readFile, rename, rm, stat } from '../../../src/android/node/fs-promises';
import { parseFile } from '../../../src/android/node/music-metadata';
import * as path from '../../../src/android/node/path';
import { mp3, PIXEL } from '../../support/audio-files';
import { FakePhone } from '../../support/fake-phone';

let phone: FakePhone;
beforeEach(() => {
  phone = new FakePhone();
  connectDevice({ host: new Host(phone.port), readFile: phone.readFile });
});

describe('paths', () => {
  const PATHS = ['/a/b/Song.mp3', '/a/b/', '/a', '/', 'Song', '.hidden', '/a/.hidden', '/a/b.c/d', 'x.tar.gz', '', 'a/b', '/a/name.', '/a//b.mp3'];

  test.each(PATHS)('takes “%s” apart like Node does', (value) => {
    expect(path.basename(value)).toBe(posix.basename(value));
    expect(path.dirname(value)).toBe(posix.dirname(value));
    expect(path.extname(value)).toBe(posix.extname(value));
    expect(path.basename(value, path.extname(value))).toBe(posix.basename(value, posix.extname(value)));
  });

  test('puts paths together like Node does', () => {
    for (const parts of [['/a', 'b'], ['/a/', '/b'], ['/a', '..', 'b'], ['a', './b'], ['/', 'x'], ['']]) {
      expect(path.join(...parts)).toBe(posix.join(...parts));
    }
    for (const value of ['/a/b/', '/a/../b', '/a//b/./c', '/']) expect(path.resolve(value)).toBe(posix.resolve(value));
    expect(path.sep).toBe('/');
  });
});

describe('hashes', () => {
  test.each(['', 'abc', 'Písnička – 歌 🎵', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'x'.repeat(1_000)])('are those of Node (%#)', (text) => {
    expect(createHash('sha256').update(text).digest('hex')).toBe(realHash('sha256').update(text).digest('hex'));
  });
});

describe('files', () => {
  test('are written in full, renamed and removed', async () => {
    const handle = await open('/data/a.json.tmp', 'w');
    await handle.writeFile('{"a":1}', 'utf8');
    await handle.sync();
    await handle.close();
    await rename('/data/a.json.tmp', '/data/a.json');
    expect(await readFile('/data/a.json', 'utf8')).toBe('{"a":1}');
    expect(phone.files.has('/data/a.json.tmp')).toBe(false);
    await rm('/data/a.json', { force: true });
    expect(phone.files.size).toBe(0);
  });

  test('that are missing say so the way Node does', async () => {
    await expect(readFile('/data/none.json', 'utf8')).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(stat('/data/none.json')).rejects.toMatchObject({ code: 'ENOENT' });
  });

  test('are listed once with all there is to know, instead of being asked for one by one', async () => {
    phone.put('/music/One.mp3', 'one', { mtimeMs: 5_000, addedMs: 9_000 });
    phone.put('/music/Album/Two.mp3', 'two');
    const entries = await readdir('/music', { withFileTypes: true });
    expect(entries.map((entry) => [entry.name, entry.isFile(), entry.isDirectory()])).toEqual([
      ['One.mp3', true, false],
      ['Album', false, true],
    ]);
    // The day a song came to the phone is known to Android, while the file keeps an older date.
    expect(await stat('/music/One.mp3')).toMatchObject({ size: 3, mtimeMs: 5_000, birthtimeMs: 9_000 });
    expect(phone.called('fs.stat')).toEqual([]);
  });
});

describe('tags', () => {
  test('are read without loading the whole song', async () => {
    const song = mp3({ title: 'Paper Lanterns', artist: 'The Beacons', album: 'Tidewater', picture: PIXEL }, 120);
    phone.put('/music/song.mp3', new Uint8Array(song));
    let read = 0;
    connectDevice({
      host: new Host(phone.port),
      readFile: async (file, start, end) => {
        read += end - start;
        return phone.readFile(file, start, end);
      },
    });
    const { common } = await parseFile('/music/song.mp3');
    expect(common).toMatchObject({ title: 'Paper Lanterns', artist: 'The Beacons', album: 'Tidewater' });
    expect(common.picture).toHaveLength(1);
    expect(read).toBeLessThan(song.length / 2);
  });

  test('give the length when asked to read to the end', async () => {
    phone.put('/music/song.mp3', new Uint8Array(mp3({ title: 'A' }, 20)));
    const { format } = await parseFile('/music/song.mp3', { duration: true });
    expect(format.duration).toBeCloseTo(20, 0);
  });
});
