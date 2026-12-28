import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { mp3, PIXEL, put } from '../support/audio-files';
import { expect, type RunningApp, test } from './support/app';

const DAY = 86_400_000;
const added = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().replace(/\.\d+/, '');
const song = (name: string, artist: string, album: string | null, date: string) => `<key>1</key><dict>
  <key>Name</key><string>${name}</string><key>Artist</key><string>${artist}</string>
  ${album ? `<key>Album</key><string>${album}</string>` : ''}
  <key>Total Time</key><integer>30000</integer><key>Date Added</key><date>${date}</date></dict>`;
const library = (...songs: string[]) =>
  `<?xml version="1.0"?><plist version="1.0"><dict><key>Tracks</key><dict>${songs.join('')}</dict><key>Playlists</key><array></array></dict></plist>`;

/** Answers the next window that asks for a file or folder. */
const willChoose = (app: RunningApp, path: string) =>
  app.electron.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [chosen] })) as never;
  }, path);
const headings = (page: Page) => page.getByRole('region', { name: 'Recently Added' }).getByRole('heading', { level: 2 }).allInnerTexts();

test('groups songs by the dates in a library from iTunes, with covers from SoundCloud', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const covers: string[] = [];
  await app.electron.context().route('https://i1.sndcdn.com/**', (route) => {
    covers.push(route.request().url());
    return route.fulfill({ body: PIXEL, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' } });
  });
  await app.electron.context().route('https://coverartarchive.org/**', (route) => {
    covers.push(route.request().url());
    return route.fulfill({ body: PIXEL, contentType: 'image/png' });
  });
  await app.electron.evaluate(() => {
    Object.assign(globalThis, {
      musicBrainzSongs: [
        {
          title: 'Slow Tide',
          'artist-credit': [{ name: 'Gull' }],
          releases: [{ title: 'Tidewater', 'release-group': { id: '956fbc58-362d-43b8-b880-3779e0508559' } }],
        },
      ],
      soundCloudSongs: {
        2082129306: {
          title: 'Paper Lanterns - Glass Harbour by gull',
          author_name: 'gull',
          thumbnail_url: 'https://i1.sndcdn.com/artworks-one-t500x500.jpg',
        },
      },
    });
  });
  const music = join(app.profile, 'My Music');
  await put(join(music, 'gull - Paper Lanterns - Glass Harbour [2082129306].mp3'), mp3(null, 30));
  await put(join(music, 'gull - Slow Tide [2082129307].mp3'), mp3(null, 30));
  await put(join(music, 'gull - New One [2082129308].mp3'), mp3(null, 30));
  await willChoose(app, music);
  await app.button('Choose another folder…').click();
  await expect(app.row('Songs', 'Glass Harbour')).toContainText('Paper Lanterns');
  await app.open('Recently Added');
  await expect.poll(() => headings(page)).toEqual(['Today']);
  await expect.poll(() => covers).toContain('https://i1.sndcdn.com/artworks-one-t500x500.jpg');
  await expect
    .poll(() => covers)
    .toContain('https://coverartarchive.org/release-group/956fbc58-362d-43b8-b880-3779e0508559/front-500');

  const asked = await app.electron.evaluate(
    () => (globalThis as unknown as { soundCloudRequests: { url: string; cookie: string | null }[] }).soundCloudRequests,
  );
  expect([...new URL(asked[0]!.url).searchParams.keys()].sort()).toEqual(['format', 'url']);
  expect(asked[0]!.cookie).toBeNull();
  const agents = await app.electron.evaluate(
    () => (globalThis as unknown as { musicBrainzRequests: { agent: string }[] }).musicBrainzRequests.map(({ agent }) => agent),
  );
  expect(agents[0]).toMatch(/^Amethyst\/[\d.]+ \(desktop music player\)$/);

  const settings = page.getByRole('region', { name: 'Your Music Files' });
  await app.button('Settings').click();
  await willChoose(app, await put(join(app.profile, 'Wrong.xml'), '<html></html>'));
  await settings.getByRole('button', { name: 'Choose a File…' }).click();
  await expect(page.getByText('That file is not a library exported from iTunes.')).toBeVisible();
  await willChoose(
    app,
    await put(
      join(app.profile, 'Library.xml'),
      library(song('Glass Harbour', 'Paper Lanterns', null, added(1)), song('Slow Tide', 'The Tides', 'Tidewater', added(3 * 366))),
    ),
  );
  await settings.getByRole('button', { name: 'Choose a File…' }).click();
  await expect(settings).toContainText('2 songs in your folders got their dates and details from “Library.xml”.');
  await page.keyboard.press('Escape');

  const year = new Date(Date.now() - 3 * 366 * DAY).getFullYear();
  await expect.poll(() => headings(page)).toEqual(['Today', 'Yesterday', String(year)]);
  await expect(page.getByRole('list', { name: `Added: ${year}` }).getByRole('button', { name: 'Tidewater, The Tides' })).toBeVisible();
  const single = page.getByRole('list', { name: 'Added: Yesterday' }).getByRole('button', { name: 'Glass Harbour, Paper Lanterns' });
  await single.click();
  await expect(app.display).toContainText('Glass Harbour');
  await expect(app.button('Pause')).toBeVisible();

  // The library is kept, even when its file is gone.
  await app.restart();
  await app.open('Recently Added');
  await expect.poll(() => headings(app.page)).toEqual(['Today', 'Yesterday', String(year)]);
  await app.button('Settings').click();
  await app.page.getByRole('region', { name: 'Your Music Files' }).getByRole('button', { name: 'Remove', exact: true }).click();
  await app.page.keyboard.press('Escape');
  await expect.poll(() => headings(app.page)).toEqual(['Today']);
  expect(app.errors).toEqual([]);
});
