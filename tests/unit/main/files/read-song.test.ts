import { join } from 'node:path';
import { expect, test } from 'vitest';
import { readSong } from '../../../../src/main/files/read-song';
import { mp3, PIXEL, put } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

test('reads the tags of a song', async () => {
  const path = await put(
    join(await tempDir(), 'x.mp3'),
    mp3({
      title: 'Žluťoučký kůň',
      artist: 'Juniper Static',
      album: 'Night Maps',
      albumArtist: 'Various Artists',
      genre: 'Electronic',
      track: '3/12',
      disc: '2/2',
      year: '2019',
      picture: PIXEL,
    }),
  );
  const { track, hasPicture } = await readSong(path);
  expect(track).toMatchObject({
    source: 'file',
    title: 'Žluťoučký kůň',
    artist: 'Juniper Static',
    album: 'Night Maps',
    albumArtist: 'Various Artists',
    genre: 'Electronic',
    trackNumber: 3,
    discNumber: 2,
    explicit: false,
  });
  expect(track.releaseDate).toMatch(/^2019/);
  expect(track.durationMs).toBeGreaterThan(1_800);
  expect(track.durationMs).toBeLessThan(2_200);
  expect(track.id).toMatch(/^file:[\da-f]{24}$/);
  expect(track.playParams).toEqual({ file: `amethyst-files://song/${track.id.slice(5)}` });
  expect(hasPicture).toBe(true);
});

test('falls back on the file name', async () => {
  const folder = await tempDir();
  const { track, hasPicture } = await readSong(await put(join(folder, 'My Song.mp3'), mp3(null)));
  expect(track).toMatchObject({ title: 'My Song', artist: 'Unknown Artist', album: '' });
  expect(track).not.toHaveProperty('libraryAlbumId');
  expect(hasPicture).toBe(false);
  // A damaged file is still listed, so that it does not vanish without a word.
  const damaged = await readSong(await put(join(folder, 'Broken.flac'), 'not music at all'));
  expect(damaged.track).toMatchObject({ title: 'Broken', durationMs: 0 });
});

test('gives songs of one album the same album, wherever they are, but not two albums with one name', async () => {
  const folder = await tempDir();
  const albumOf = async (name: string, tags: Parameters<typeof mp3>[0]) =>
    (await readSong(await put(join(folder, name), mp3(tags)))).track.libraryAlbumId;
  const first = await albumOf('cd1/1.mp3', { album: 'Hits', albumArtist: 'A', artist: 'A' });
  expect(await albumOf('cd2/1.mp3', { album: 'hits ', albumArtist: 'a', artist: 'A feat. B' })).toBe(first);
  expect(await albumOf('other/1.mp3', { album: 'Hits', albumArtist: 'B' })).not.toBe(first);
  // Without an album artist, songs belong together when they are in one folder.
  const mix = await albumOf('mix/1.mp3', { album: 'Mixtape', artist: 'A' });
  expect(await albumOf('mix/2.mp3', { album: 'Mixtape', artist: 'B' })).toBe(mix);
  expect(await albumOf('mix2/1.mp3', { album: 'Mixtape', artist: 'C' })).not.toBe(mix);
});

test('counts the length of a file that does not say it', async () => {
  // Raw AAC: each frame is 1,024 samples at 44.1 kHz, and nothing says how many there are.
  const frame = (length: number) =>
    Buffer.concat([
      Buffer.from([0xff, 0xf1, 0x50, 0x80 | (length >> 11), (length >> 3) & 0xff, ((length & 7) << 5) | 0x1f, 0xfc]),
      Buffer.alloc(length - 7),
    ]);
  const sound = Buffer.concat(Array.from({ length: 2_000 }, (_, index) => frame(200 + (index % 50))));
  const { track } = await readSong(await put(join(await tempDir(), 'x.aac'), sound));
  expect(track.durationMs).toBeCloseTo((2_000 * 1_024) / 44.1, -2);
});
