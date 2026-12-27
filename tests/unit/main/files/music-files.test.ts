import { readFile, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { FilesReport } from '@shared/files';
import { MusicFiles } from '../../../../src/main/files/music-files';
import { readSong } from '../../../../src/main/files/read-song';
import { mp3, put } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

let root: string;
let music: string;
let reports: FilesReport[];
const read = vi.fn(readSong);

beforeEach(async () => {
  root = await tempDir();
  music = join(root, 'Music');
  reports = [];
  read.mockClear();
  await put(join(music, 'Album/01 One.mp3'), mp3({ title: 'One' }));
  await put(join(music, 'Album/Deeper/Two.MP3'), mp3({ title: 'Two' }));
  await put(join(music, 'Album/cover.jpg'), 'picture');
  await put(join(music, 'notes.txt'), 'text');
  await put(join(music, '.hidden/Three.mp3'), mp3({ title: 'Three' }));
});

const opened: MusicFiles[] = [];
const open = async () => {
  const files = await MusicFiles.open(join(root, 'files.json'), { onChange: (report) => reports.push(report), read });
  opened.push(files);
  return files;
};
// The list is written in the background, and the folder is removed after the test.
afterEach(() => Promise.all(opened.splice(0).map((files) => files.settled())));
const titles = (files: MusicFiles) => files.report.tracks!.map(({ title }) => title).sort();

describe('music files', () => {
  test('finds the songs in a folder and below it', async () => {
    const files = await open();
    expect(files.report).toEqual({ folders: [], scan: null, lookingUp: 0, library: null, tracks: [] });
    await files.addFolder(music);
    expect(titles(files)).toEqual(['One', 'Two']);
    expect(files.report.folders).toEqual([{ path: music, isMissing: false }]);
    expect(reports.some(({ scan }) => scan !== null)).toBe(true);
    expect(reports.at(-1)).toMatchObject({ scan: null, tracks: [{}, {}] });
  });

  test('remembers them, and reads only what is new or changed', async () => {
    const before = await open();
    await before.addFolder(music);
    await before.settled();
    const ids = before.report.tracks!.map(({ id }) => id).sort();
    read.mockClear();

    const files = await open();
    expect(titles(files)).toEqual(['One', 'Two']);
    await files.scan();
    expect(read).not.toHaveBeenCalled();
    expect(files.report.tracks!.map(({ id }) => id).sort()).toEqual(ids);

    await put(join(music, 'Album/01 One.mp3'), mp3({ title: 'One, again' }, 3));
    await put(join(music, 'New.mp3'), mp3({ title: 'New' }));
    await rm(join(music, 'Album/Deeper/Two.MP3'));
    await files.scan();
    expect(read).toHaveBeenCalledTimes(2);
    expect(titles(files)).toEqual(['New', 'One, again']);
  });

  test('reads songs once more when an older version could not tell how long they are', async () => {
    const before = await MusicFiles.open(join(root, 'files.json'), {
      onChange: () => undefined,
      read: async (path) => {
        const reading = await readSong(path);
        return { ...reading, track: { ...reading.track, durationMs: 0 } };
      },
    });
    await before.addFolder(music);
    await before.settled();
    const saved = JSON.parse(await readFile(join(root, 'files.json'), 'utf8')) as { songs: Record<string, unknown>[] };
    for (const song of saved.songs) delete song['reader'];
    await writeFile(join(root, 'files.json'), JSON.stringify(saved));

    const files = await open();
    await files.scan();
    expect(read).toHaveBeenCalledTimes(2);
    expect(files.report.tracks!.every(({ durationMs }) => durationMs > 1_800)).toBe(true);
    // Those that really have no length are not read at every start.
    await put(join(music, 'Broken.mp3'), 'not music');
    await files.scan();
    read.mockClear();
    await files.scan();
    expect(read).not.toHaveBeenCalled();
  });

  test('shows a decorated name without its ornaments, unless the song has tags', async () => {
    const divider = '⊹₊ ˚‧︵‿₊୨ ᰔ ୧₊‿︵‧ ˚ ₊⊹';
    await put(join(music, `Paper Lanterns ${divider} Glass Harbour ${divider} free.mp3`), mp3(null));
    await put(join(music, 'Marlow ☆ - Low Tide ♡.mp3'), mp3(null));
    await put(join(music, `☆ gull ☆ - Marlow Reed ${divider} Tidewater [2082129306].mp3`), mp3(null));
    await put(join(music, 'Tagged.mp3'), mp3({ title: '☆ One ☆' }));
    const files = await open();
    await files.addFolder(music);
    const songs = Object.fromEntries(files.report.tracks!.map((track) => [track.title, track]));
    expect(songs['Glass Harbour']).toMatchObject({ artist: 'Paper Lanterns' });
    expect(songs['Tidewater']).toMatchObject({ artist: 'Marlow Reed' });
    expect(songs['Marlow - Low Tide']).toBeDefined();
    expect(songs['☆ One ☆']).toBeDefined();
    // Nothing was looked up, so there is nothing to take back.
    expect(Object.values(songs).some(({ hasFoundDetails }) => hasFoundDetails)).toBe(false);

    // What is found still replaces a name that came from the file.
    const waiting = files.nextToLookUp()!;
    expect(waiting.track.title).toBe('Marlow - Low Tide');
    files.saveDetails(waiting, { title: 'Low Tide', artist: 'Marlow' });
    expect(files.report.tracks!.find(({ title }) => title === 'Low Tide')).toMatchObject({ artist: 'Marlow' });
  });

  test('says nothing about songs when nothing has changed', async () => {
    const files = await open();
    await files.addFolder(music);
    reports = [];
    await files.scan();
    expect(reports.every(({ tracks }) => tracks === undefined)).toBe(true);
  });

  test('keeps the songs of a drive that is not connected', async () => {
    const files = await open();
    await files.addFolder(music);
    await rename(music, `${music}-away`);
    await files.scan();
    expect(titles(files)).toEqual(['One', 'Two']);
    expect(files.report.folders).toEqual([{ path: music, isMissing: true }]);
    await rename(`${music}-away`, music);
    await files.scan();
    expect(files.report.folders).toEqual([{ path: music, isMissing: false }]);
  });

  test('does not list a folder twice, or one inside another', async () => {
    const files = await open();
    await files.addFolder(join(music, 'Album'));
    await files.addFolder(music);
    await files.addFolder(join(music, 'Album'));
    expect(files.report.folders.map(({ path }) => path)).toEqual([music]);
    expect(titles(files)).toEqual(['One', 'Two']);
    // A similar name is not a folder inside.
    await put(join(root, 'Music2/Other.mp3'), mp3({ title: 'Other' }));
    await files.addFolder(join(root, 'Music2'));
    expect(files.report.folders).toHaveLength(2);
    expect(titles(files)).toEqual(['One', 'Other', 'Two']);
  });

  test('forgets a folder, also while it is being read', async () => {
    const files = await open();
    const adding = files.addFolder(music);
    await files.removeFolder(music);
    await adding;
    expect(files.report).toEqual({ folders: [], scan: null, lookingUp: 0, library: null, tracks: [] });
    await files.settled();
    expect((await open()).report.tracks).toEqual([]);
  });

  test('knows the file behind an ID, and no others', async () => {
    const files = await open();
    await files.addFolder(join(music, 'Album/Deeper'));
    const [track] = files.report.tracks!;
    expect(files.find(track!.id.slice(5))?.path).toBe(join(music, 'Album/Deeper/Two.MP3'));
    expect(files.find('../../secret')).toBeUndefined();
    expect(files.find('constructor')).toBeUndefined();
  });

  test('gives songs a cover from the file or the folder, and a new address when it changes', async () => {
    const files = await open();
    await files.addFolder(music);
    const cover = (title: string) => files.report.tracks!.find((track) => track.title === title)?.artwork?.url;
    expect(cover('One')).toMatch(/^amethyst-files:\/\/cover\/[\da-f]{24}\?v=\d+&size=\{w\}$/);
    expect(cover('Two')).toBeUndefined();
    const before = cover('One');
    await utimes(join(music, 'Album/cover.jpg'), new Date(), new Date(Date.now() + 5_000));
    await files.scan();
    expect(cover('One')).not.toBe(before);
  });
});

describe('with a library from iTunes', () => {
  const songs = [
    { title: 'Glass Harbour', artist: 'Paper Lanterns', album: 'Tidewater', durationMs: 2_000, dateAdded: '2020-06-26T08:10:36.000Z' },
  ];
  const named = (files: MusicFiles, title: string) => files.report.tracks!.find((track) => track.title === title);

  test('songs have the date, artist and album they have there', async () => {
    await put(join(music, 'gull - Glass Harbour [2082129306].mp3'), mp3(null));
    const files = await open();
    await files.addFolder(music);
    // The name of a download is taken apart in any case.
    expect(named(files, 'Glass Harbour')).toMatchObject({ artist: 'gull', album: '' });
    expect(named(files, 'Glass Harbour')!.hasFoundDetails).toBeUndefined();

    files.setLibrary({ name: 'Library.xml', songs });
    expect(reports.at(-1)).toMatchObject({ library: { name: 'Library.xml', songs: 1, matched: 1 }, tracks: [{}, {}, {}] });
    expect(named(files, 'Glass Harbour')).toMatchObject({
      artist: 'Paper Lanterns',
      album: 'Tidewater',
      dateAdded: '2020-06-26T08:10:36.000Z',
      libraryAlbumId: expect.stringMatching(/^file-album:/),
    });

    files.setLibrary(null);
    expect(reports.at(-1)).toMatchObject({ library: null });
    expect(named(files, 'Glass Harbour')).toMatchObject({ artist: 'gull', album: '' });
  });

  test('songs that come later are found in it too, and tags still win', async () => {
    const files = await open();
    files.setLibrary({ name: 'Library.xml', songs });
    await put(join(music, 'x.mp3'), mp3({ title: 'Glass Harbour', artist: 'Paper Lanterns', album: 'Singles' }));
    await files.addFolder(music);
    expect(files.report.library).toMatchObject({ matched: 1 });
    expect(named(files, 'Glass Harbour')).toMatchObject({ album: 'Singles', dateAdded: '2020-06-26T08:10:36.000Z' });
  });

  test('a new library gives songs that nobody knew another chance, but the next start does not', async () => {
    await put(join(music, 'gull - Glass Harbour [2082129306].mp3'), mp3(null));
    const library = { name: 'Library.xml', songs: [{ ...songs[0]!, album: '' }] };
    const files = await open();
    files.setLibrary(library);
    await files.addFolder(music);
    const waiting = () => files.nextToLookUp()?.path;
    while (waiting()) files.saveDetails(files.nextToLookUp()!, null);
    await files.settled();

    const later = await open();
    later.setLibrary(library, { isNew: false });
    expect(later.nextToLookUp()).toBeUndefined();
    later.setLibrary(library);
    expect(later.nextToLookUp()?.path).toContain('Glass Harbour');
    // Remembered, in case the app is closed before anyone answers.
    await later.settled();
    const last = await open();
    last.setLibrary(library, { isNew: false });
    expect(last.nextToLookUp()?.path).toContain('Glass Harbour');
  });

  test('tidies the name even when the library knows only other things', async () => {
    await put(join(music, 'gull - Glass Harbour ♡ [2082129306].mp3'), mp3(null));
    const files = await open();
    const { artist: _none, ...song } = songs[0]!;
    files.setLibrary({ name: 'Library.xml', songs: [{ ...song, genre: 'Folk' }] });
    await files.addFolder(music);
    expect(named(files, 'Glass Harbour')).toMatchObject({ artist: 'gull', genre: 'Folk' });
  });

  test('wrong details can go, but the date stays', async () => {
    await put(join(music, 'gull - Glass Harbour [2082129306].mp3'), mp3(null));
    const files = await open();
    files.setLibrary({ name: 'Library.xml', songs });
    await files.addFolder(music);
    files.setLookup(named(files, 'Glass Harbour')!.id, 'decline');
    expect(named(files, 'Glass Harbour')).toMatchObject({ artist: 'gull', dateAdded: '2020-06-26T08:10:36.000Z' });
  });
});
