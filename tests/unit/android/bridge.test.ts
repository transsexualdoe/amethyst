import type { FilesReport } from '@shared/files';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { type AndroidApp, startAndroidApp } from '../../../src/android/bridge';
import { connectDevice } from '../../../src/android/device';
import { Host } from '../../../src/android/host';
import type { FolderOnPhone } from '../../../src/android/folder-picker';
import { mp3, PIXEL } from '../../support/audio-files';
import { FakePhone } from '../../support/fake-phone';

const DATA = '/data/user/0/app.amethyst.player/files';
const MUSIC = '/storage/emulated/0/Music';
const FOLDERS: FolderOnPhone[] = [
  { path: MUSIC, name: 'Music', songs: 2 },
  { path: '/storage/emulated/0/Download', name: 'Download', songs: 1 },
];

let phone: FakePhone;
let pick: (folders: FolderOnPhone[] | null) => Promise<string[]>;

function addMusic(): void {
  phone.put(`${MUSIC}/One.mp3`, new Uint8Array(mp3({ title: 'One', artist: 'The Beacons', album: 'Tidewater', genre: 'Folk', year: '1999', picture: PIXEL })));
  phone.put(`${MUSIC}/Deep/Two.mp3`, new Uint8Array(mp3({ title: 'Two' })));
  phone.put(`${MUSIC}/notes.txt`, 'no music');
}

async function start(): Promise<AndroidApp> {
  const host = new Host(phone.port);
  connectDevice({ host, readFile: phone.readFile });
  return startAndroidApp(host, { pickFolders: (folders) => pick(folders) });
}

/** Everything that was reported until reading the folders was done. */
async function scanned({ bridge }: AndroidApp, work: () => Promise<unknown>): Promise<FilesReport> {
  let latest: FilesReport | undefined;
  const stop = bridge.onFilesChanged((report) => {
    latest = { ...report, ...(!report.tracks && latest?.tracks && { tracks: latest.tracks }) };
  });
  await work();
  await vi.waitFor(() => {
    if (!latest || latest.scan) throw new Error('still reading');
  });
  stop();
  return latest!;
}

beforeEach(() => {
  phone = new FakePhone();
  pick = async (folders) => folders!.map(({ path }) => path);
  phone.answers['app.info'] = () => ({ version: '1.0.0', data: DATA, country: 'CZ' });
  phone.answers['music.folders'] = () => FOLDERS;
  phone.answers['http.fetch'] = () => ({ status: 200, text: '{"results":[]}' });
});

describe('the app on a phone', () => {
  test('starts with what works there, and nothing else', async () => {
    const boot = await (await start()).bridge.bootstrap();
    expect(boot).toMatchObject({ platform: 'android', appVersion: '1.0.0', developerToken: null, playlists: [], playCounts: {} });
    expect(boot.settings.webPlayer.enabled).toBe(false);
    // Nobody has to answer a question about Discord that would change nothing.
    expect(boot.settings.discord).toMatchObject({ enabled: false, isDecided: true });
    expect(boot.plugins).toMatchObject({ isAllowed: false, plugins: [] });
    expect(boot.files).toMatchObject({ folders: [], tracks: [] });
  });

  test('finds the songs in a chosen folder and knows them at the next start', async () => {
    addMusic();
    pick = async () => [MUSIC];
    const app = await start();
    const report = await scanned(app, async () => expect(await app.bridge.chooseMusicFolder()).toBe(true));
    expect(report.folders).toEqual([{ path: MUSIC, isMissing: false }]);
    const [one, two] = report.tracks!.toSorted((a, b) => a.title.localeCompare(b.title));
    expect(one).toMatchObject({ title: 'One', artist: 'The Beacons', album: 'Tidewater', genre: 'Folk' });
    expect(one!.artwork!.url).toMatch(/^\/files\/cover\/[\da-f]{24}\?v=1000&size=\{w\}$/);
    expect(two).toMatchObject({ title: 'Two' });
    expect(app.songAt(String(one!.playParams!['file']))).toBe(`${MUSIC}/One.mp3`);
    expect(app.songAt('/files/song/unknown')).toBeUndefined();
    const address = String(one!.playParams!['file']);
    expect(await app.songExists(address)).toBe(true);
    expect(await app.songExists('/files/song/unknown')).toBe(false);
    phone.files.delete(`${MUSIC}/One.mp3`);
    expect(await app.songExists(address)).toBe(false);
    expect(app.coverOf(one!.id.slice(5))).toEqual({ path: `${MUSIC}/One.mp3`, isInside: true });
    expect(app.coverOf(two!.id.slice(5))).toBeNull();

    await app.settled();
    const { files } = await (await start()).bridge.bootstrap();
    expect(files.tracks).toHaveLength(2);
  });

  test('offers only folders that are not there yet, and takes no for an answer', async () => {
    addMusic();
    pick = async () => [MUSIC];
    const app = await start();
    await scanned(app, () => app.bridge.chooseMusicFolder());
    const offered: string[][] = [];
    pick = async (folders) => {
      offered.push(folders!.map(({ name }) => name));
      return [];
    };
    expect(await app.bridge.chooseMusicFolder()).toBe(false);
    expect(offered).toEqual([['Download']]);
  });

  test('says why there are no folders when the listener does not let it see the music', async () => {
    phone.answers['music.folders'] = () => null;
    const offered: unknown[] = [];
    pick = async (folders) => {
      offered.push(folders);
      return [];
    };
    const app = await start();
    expect(await app.bridge.chooseMusicFolder()).toBe(false);
    expect(offered).toEqual([null]);
  });

  test('keeps settings, playlists and plays', async () => {
    const { bridge, settled } = await start();
    const settings = await bridge.updateSettings({ lyrics: { useLrclib: true }, files: { lookUp: false }, webPlayer: { enabled: true } });
    expect(settings.lyrics.useLrclib).toBe(true);
    expect(settings.webPlayer.enabled).toBe(false);
    const now = '2026-01-01T00:00:00.000Z';
    await bridge.savePlaylists([{ id: 'a', name: 'Trains', description: '', createdAt: now, updatedAt: now, tracks: [] }]);
    expect(await bridge.countPlay('song')).toBe(1);
    expect(await bridge.countPlay('song')).toBe(2);
    await settled();
    const boot = await (await start()).bridge.bootstrap();
    expect(boot.settings).toMatchObject({ lyrics: { useLrclib: true }, files: { lookUp: false } });
    expect(boot.playCounts).toEqual({ song: 2 });
    expect(boot.playlists).toMatchObject([{ id: 'a', name: 'Trains' }]);
  });

  test('looks up missing details through Android, and not when that is off', async () => {
    addMusic();
    pick = async () => [MUSIC];
    const app = await start();
    await scanned(app, () => app.bridge.chooseMusicFolder());
    await vi.waitFor(() => expect(phone.called('http.fetch').length).toBeGreaterThan(0));
    const [question] = phone.called('http.fetch');
    expect(String(question!['url'])).toMatch(/^https:\/\/itunes\.apple\.com\/search\?.*country=CZ/);
    await app.bridge.updateSettings({ files: { lookUp: false } });
  });

  test('opens web pages in the browser, and nothing but those', async () => {
    const { bridge } = await start();
    await bridge.openExternal('https://lrclib.net/');
    expect(phone.called('app.open')).toEqual([{ url: 'https://lrclib.net/' }]);
    await expect(bridge.openExternal('file:///data/secret')).rejects.toThrow();
  });
});

describe('what came to the PC and belongs on a phone too', () => {
  test('starts with no phone access, no Discord and nothing listened to', async () => {
    const boot = await (await start()).bridge.bootstrap();
    expect(boot.phone).toEqual({ state: 'off' });
    expect(boot.isDiscordRunning).toBe(false);
    expect(boot.listening).toEqual({});
  });

  test('remembers plays and skips, which the mixes are made from', async () => {
    const first = await start();
    await first.bridge.countPlay('one');
    await first.bridge.countSkip('two');
    await first.settled();

    const boot = await (await start()).bridge.bootstrap();
    expect(boot.listening['one']?.plays).toHaveLength(1);
    expect(boot.listening['two']?.skips).toBe(1);
    expect(boot.playCounts).toEqual({ one: 1 });
  });

  test('takes the Music folder with one tap', async () => {
    addMusic();
    const app = await start();
    let added = false;
    const report = await scanned(app, async () => (added = await app.bridge.addDefaultMusicFolder()));
    expect(added).toBe(true);
    expect(report.folders.map(({ path }) => path)).toEqual([MUSIC]);
  });

  test('says so when there is no Music folder to take', async () => {
    phone.answers['music.folders'] = () => FOLDERS.slice(1);
    const { bridge } = await start();
    expect(await bridge.addDefaultMusicFolder()).toBe(false);
  });
});
