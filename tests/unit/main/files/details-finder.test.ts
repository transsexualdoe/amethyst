import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { FilesReport } from '@shared/files';
import type { Track } from '@shared/track';
import type { Candidate } from '../../../../src/main/files/details';
import { DetailsFinder } from '../../../../src/main/files/details-finder';
import { MusicFiles } from '../../../../src/main/files/music-files';
import { readSong } from '../../../../src/main/files/read-song';
import type { SoundCloudSong } from '../../../../src/main/files/soundcloud';
import { mp3, PIXEL, put, type Tags } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

const hit = (title: string, overrides: Partial<Candidate> = {}): Candidate => ({
  title,
  artist: 'Juniper Static',
  album: 'Night Maps',
  genre: 'Electronic',
  releaseDate: '2019',
  durationMs: 2_000,
  artworkUrl: 'https://is1-ssl.mzstatic.com/a/{w}x{h}bb.jpg',
  ...overrides,
});

let root: string;
const cleanUp: (() => Promise<void>)[] = [];
beforeEach(async () => void (root = await tempDir()));
afterEach(async () => {
  for (const end of cleanUp.splice(0).reverse()) await end();
});

async function open(search: (term: string) => Promise<Candidate[]>, { enabled = true, cover = async (_id: string): Promise<SoundCloudSong | null> => null, archive = async (_song: Track): Promise<string | null> => null } = {}) {
  const waits: number[] = [];
  const reports: FilesReport[] = [];
  const files = await MusicFiles.open(join(root, 'files.json'), {
    read: readSong,
    onChange: (report) => {
      reports.push(report);
      if (report.scan === null) finder.wake();
    },
  });
  const asked = vi.fn(search);
  const coverAsked = vi.fn(cover);
  const archiveAsked = vi.fn(archive);
  const finder = new DetailsFinder({
    files,
    search: asked,
    findUpload: coverAsked,
    findCover: archiveAsked,
    wait: async (milliseconds) => {
      waits.push(milliseconds);
      await new Promise((resolve) => setImmediate(resolve));
    },
  });
  finder.configure({ enabled });
  cleanUp.push(async () => {
    finder.dispose();
    await files.settled();
  });
  const named = (title: string) => files.report.tracks!.find((track) => track.title === title);
  return { files, finder, asked, coverAsked, archiveAsked, waits, reports, named };
}
const add = (name: string, tags: Tags | null) => put(join(root, 'Music', name), mp3(tags));
const music = () => join(root, 'Music');

test('fills in what is missing, slowly, and remembers it', async () => {
  await add('Glass.mp3', null);
  await add('Harbour.mp3', null);
  const { files, asked, waits, named } = await open(async (term) => [hit(term)]);
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(named('Glass')).toMatchObject({ artist: 'Juniper Static', album: 'Night Maps', hasFoundDetails: true });
  expect(asked).toHaveBeenCalledTimes(2);
  // Apple allows about 20 questions a minute.
  expect(waits.every((wait) => wait >= 3_000)).toBe(true);
  await files.settled();

  const again = await open(async () => []);
  expect(again.named('Harbour')).toMatchObject({ artist: 'Juniper Static' });
  await again.files.scan();
  expect(again.named('Harbour')).toMatchObject({ artist: 'Juniper Static' });
  expect(again.asked).not.toHaveBeenCalled();
});

test('leaves the files themselves as they are', async () => {
  const path = await add('Glass.mp3', null);
  const before = await readFile(path);
  const { files, named } = await open(async (term) => [hit(term)]);
  await files.addFolder(music());
  await vi.waitFor(() => expect(named('Glass')?.artist).toBe('Juniper Static'));
  expect((await readFile(path)).equals(before)).toBe(true);
});

test('asks once for songs that nobody knows', async () => {
  await add('Mystery.mp3', null);
  const { files, asked, named } = await open(async () => []);
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  await files.scan();
  expect(asked).toHaveBeenCalledTimes(1);
  expect(named('Mystery')).toMatchObject({ artist: 'Unknown Artist' });
});

test('asks once for an album that only lacks its cover', async () => {
  const tags = { artist: 'Juniper Static', albumArtist: 'Juniper Static', album: 'Night Maps' };
  for (const title of ['One', 'Two', 'Three']) await add(`${title}.mp3`, { ...tags, title });
  const { files, asked, named } = await open(async () => ['One', 'Two', 'Three'].map((title) => hit(title)));
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(asked).toHaveBeenCalledTimes(1);
  for (const title of ['One', 'Two', 'Three']) expect(named(title)).toMatchObject({ genre: 'Electronic', artwork: {} });
});

test('puts a song with the others of its album in the same folder', async () => {
  await add('One.mp3', { title: 'One', artist: 'Juniper Static', album: 'Night Maps' });
  await add('Two.mp3', null);
  const { files, named } = await open(async () => [hit('One'), hit('Two')]);
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(named('Two')!.album).toBe('Night Maps');
  expect(named('Two')!.libraryAlbumId).toBe(named('One')!.libraryAlbumId);
});

test('waits longer and longer while Apple cannot be reached, then goes on', async () => {
  await add('Glass.mp3', null);
  let failures = 3;
  const { files, waits, named } = await open(async (term) => {
    if (failures-- > 0) throw new Error('offline');
    return [hit(term)];
  });
  await files.addFolder(music());
  await vi.waitFor(() => expect(named('Glass')?.artist).toBe('Juniper Static'));
  const [first, second, third] = waits;
  expect(first).toBeGreaterThanOrEqual(30_000);
  expect(second).toBeGreaterThan(first!);
  expect(third).toBeGreaterThan(second!);
});

test('asks nothing while it is turned off', async () => {
  await add('Glass.mp3', null);
  const { files, finder, asked, named } = await open(async (term) => [hit(term)], { enabled: false });
  await files.addFolder(music());
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(asked).not.toHaveBeenCalled();
  finder.configure({ enabled: true });
  await vi.waitFor(() => expect(named('Glass')?.artist).toBe('Juniper Static'));
  // What was found stays.
  finder.configure({ enabled: false });
  expect(named('Glass')?.artist).toBe('Juniper Static');
});

test('takes wrong details away for good, until asked to look again', async () => {
  await add('Glass.mp3', null);
  const { files, finder, asked, named } = await open(async (term) => [hit(term)]);
  await files.addFolder(music());
  await vi.waitFor(() => expect(named('Glass')?.artist).toBe('Juniper Static'));
  const { id } = named('Glass')!;
  files.setLookup(id, 'decline');
  expect(named('Glass')).toMatchObject({ artist: 'Unknown Artist', album: '' });
  await put(join(music(), 'Glass.mp3'), mp3(null, 3));
  await files.scan();
  finder.wake();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(asked).toHaveBeenCalledTimes(1);
  files.setLookup(id, 'again');
  finder.wake();
  await vi.waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
  // Only songs it knows.
  expect(() => files.setLookup('file:nothing', 'again')).not.toThrow();
});

const upload: SoundCloudSong = {
  title: 'Juniper Static - Glass',
  uploader: 'gull',
  artworkUrl: 'https://i1.sndcdn.com/artworks-abc-t500x500.jpg',
};

test('gets the cover of a download from SoundCloud, once', async () => {
  await add('gull - Juniper Static - Glass [2082129306].mp3', null);
  const { files, coverAsked, named } = await open(async () => [], { cover: async () => upload });
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(coverAsked.mock.calls).toEqual([['2082129306']]);
  expect(named('Glass')).toMatchObject({ artist: 'Juniper Static', artwork: { url: upload.artworkUrl }, hasFoundDetails: true });
  await files.settled();

  const again = await open(async () => [], { cover: async () => null });
  await again.files.scan();
  expect(again.named('Glass')).toMatchObject({ artwork: { url: upload.artworkUrl } });
  expect(again.coverAsked).not.toHaveBeenCalled();
});

test('prefers the cover in the file, then the one of the upload, then that of Apple, then the uploader’s picture', async () => {
  const name = 'gull - Juniper Static - Glass [2082129306].mp3';
  await add(name, { title: 'Inside', picture: PIXEL });
  const inside = await open(async () => [], { cover: async () => upload });
  await inside.files.addFolder(music());
  await vi.waitFor(() => expect(inside.files.report.lookingUp).toBe(0));
  expect(inside.coverAsked).not.toHaveBeenCalled();
  expect(inside.named('Inside')!.artwork!.url).toMatch(/^amethyst-files:/);
  await inside.files.settled();

  await add(name, null);
  const avatar = { ...upload, artworkUrl: 'https://i1.sndcdn.com/avatars-abc-t500x500.jpg' };
  const urlOf = async (cover: SoundCloudSong, hits: Candidate[]) => {
    await rm(join(root, 'files.json'));
    const { files, named } = await open(async () => hits, { cover: async () => cover });
    await files.addFolder(music());
    await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
    await files.settled();
    return named('Glass')!.artwork?.url;
  };
  expect(await urlOf(upload, [hit('Glass')])).toBe(upload.artworkUrl);
  expect(await urlOf(avatar, [hit('Glass')])).toMatch(/mzstatic/);
  expect(await urlOf(avatar, [])).toBe(avatar.artworkUrl);
});

test('does not take the cover of another song with that number', async () => {
  await add('gull - Juniper Static - Glass [2082129306].mp3', null);
  const { files, named } = await open(async () => [], {
    cover: async () => ({ ...upload, title: 'Something Else', uploader: 'stranger' }),
  });
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(named('Glass')!.artwork).toBeUndefined();
});

test('goes on with Apple while SoundCloud cannot be reached', async () => {
  await add('gull - Juniper Static - Glass [2082129306].mp3', null);
  const { files, named, waits } = await open(async () => [hit('Glass')], {
    cover: async () => {
      throw new Error('offline');
    },
  });
  await files.addFolder(music());
  await vi.waitFor(() => expect(named('Glass')).toMatchObject({ album: 'Night Maps' }));
  await vi.waitFor(() => expect(waits).toEqual(expect.arrayContaining([30_000, 60_000])));
});

test('takes a wrong cover away for good as well', async () => {
  await add('gull - Juniper Static - Glass [2082129306].mp3', null);
  const { files, coverAsked, named } = await open(async () => [], { cover: async () => upload });
  await files.addFolder(music());
  await vi.waitFor(() => expect(named('Glass')!.artwork).toBeDefined());
  files.setLookup(named('Glass')!.id, 'decline');
  expect(named('Glass')!.artwork).toBeUndefined();
  expect(named('Glass')!.hasFoundDetails).toBeUndefined();
  await files.scan();
  expect(coverAsked).toHaveBeenCalledTimes(1);
  files.setLookup(named('Glass')!.id, 'again');
  await vi.waitFor(() => expect(named('Glass')!.artwork).toBeDefined());
});

test('gets the covers of the newest songs first', async () => {
  for (const id of [11111, 22222, 33333]) await add(`gull - Song ${id} [${id}].mp3`, null);
  const { files, coverAsked } = await open(async () => []);
  const song = (id: number, day: number) => ({
    title: `Song ${id}`,
    artist: 'gull',
    durationMs: 2_000,
    dateAdded: `2020-01-0${day}T00:00:00.000Z`,
  });
  files.setLibrary({ name: 'Library.xml', songs: [song(11111, 2), song(22222, 3), song(33333, 1)] });
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(coverAsked.mock.calls.flat()).toEqual(['22222', '11111', '33333']);
});

const ARCHIVE = 'https://coverartarchive.org/release-group/1/front-500';

test('asks MusicBrainz only for covers that neither SoundCloud nor Apple has', async () => {
  await add('gull - Juniper Static - Glass [2082129306].mp3', null);
  await add('gull - Juniper Static - Harbour [2082129307].mp3', null);
  await add('gull - Juniper Static - Tide [2082129308].mp3', null);
  const { files, archiveAsked, named } = await open(async (term) => (term.includes('Harbour') ? [hit('Harbour')] : []), {
    cover: async (id) => (id === '2082129306' ? upload : null),
    archive: async () => ARCHIVE,
  });
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  expect(archiveAsked.mock.calls.map(([{ title, artist }]) => `${artist} ${title}`)).toEqual(['Juniper Static Tide']);
  expect(named('Glass')!.artwork!.url).toBe(upload.artworkUrl);
  expect(named('Harbour')!.artwork!.url).toMatch(/mzstatic/);
  expect(named('Tide')).toMatchObject({ artwork: { url: ARCHIVE }, hasFoundDetails: true });
  await files.settled();

  const again = await open(async () => [], { archive: async () => null });
  await again.files.scan();
  expect(again.named('Tide')!.artwork!.url).toBe(ARCHIVE);
  expect(again.archiveAsked).not.toHaveBeenCalled();
  again.files.setLookup(again.named('Tide')!.id, 'decline');
  expect(again.named('Tide')!.artwork).toBeUndefined();
});

test('asks MusicBrainz once for a cover it does not have', async () => {
  await add('gull - Juniper Static - Tide [2082129308].mp3', null);
  const { files, archiveAsked } = await open(async () => []);
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  await files.scan();
  expect(archiveAsked).toHaveBeenCalledTimes(1);
});

test('tries MusicBrainz again after a moment, because it is often busy', async () => {
  await add('gull - Juniper Static - Tide [2082129308].mp3', null);
  let tries = 0;
  const { files, named, waits } = await open(async () => [], {
    archive: async () => {
      tries += 1;
      if (tries < 3) throw new Error('busy');
      return ARCHIVE;
    },
  });
  await files.addFolder(music());
  await vi.waitFor(() => expect(named('Tide')!.artwork?.url).toBe(ARCHIVE));
  expect(waits).toEqual(expect.arrayContaining([4_000, 8_000]));
  expect(waits).not.toContain(30_000);
});

test('searches only with names that were cleaned first, also those in tags', async () => {
  const divider = '⊹₊ ˚‧︵‿₊୨ ᰔ ୧₊‿︵‧ ˚ ₊⊹';
  await add(`Paper Lanterns ${divider} Glass Harbour ${divider} free.mp3`, null);
  await add('☆ gull ☆ - Low Tide ♡ [2082129306].mp3', null);
  await add('tagged.mp3', { title: `Marlow ${divider} Tidewater ♡`, artist: '✧ 𝐌𝐚𝐫𝐥𝐨𝐰 ✧' });
  await add('album.mp3', { title: 'One ♡', artist: 'Reed ☆', album: '☆ Night Maps ☆' });
  const { files, asked, archiveAsked, named } = await open(async () => []);
  await files.addFolder(music());
  await vi.waitFor(() => expect(files.report.lookingUp).toBe(0));
  const terms = asked.mock.calls.map(([term]) => term).sort();
  expect(terms).toEqual(['Marlow Tidewater', 'Paper Lanterns Glass Harbour', 'Reed Night Maps', 'Reed One', 'gull Low Tide']);
  const covers = archiveAsked.mock.calls.map(([{ artist, title }]) => `${artist}: ${title}`).sort();
  expect(covers).toEqual(['Marlow: Tidewater', 'Paper Lanterns: Glass Harbour', 'Reed: One', 'gull: Low Tide']);
  // Tags are shown as they are.
  expect(named('One ♡')).toMatchObject({ artist: 'Reed ☆', album: '☆ Night Maps ☆' });
});
