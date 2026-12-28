import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from './support/app';

/** Written for this test. */
const LINES = [
  '[00:00.50]Paper lanterns over the water',
  '[00:03.00]Nobody asked them to stay',
  '[00:06.00]Every light is a letter',
  '[00:20.00]Drifting the other way',
];

test('looks on LRCLIB only when asked to, and follows the song', async ({ launch }) => {
  const app = await launch();
  const { page, apple } = app;
  const asked: URL[] = [];
  apple.lrclib = (url) => {
    asked.push(url);
    return url.searchParams.get('track_name') === 'Paper Lanterns' ? { syncedLyrics: LINES.join('\n') } : null;
  };
  await app.openAlbum('Tidewater');
  await app.row('Tidewater', 'Paper Lanterns').dblclick();
  await app.button('Lyrics').click();
  await expect(page.getByText('No lyrics from Apple')).toBeVisible();
  expect(asked).toEqual([]);

  await app.button('Open Settings').click();
  await page.getByRole('switch', { name: 'Find more lyrics online' }).click();
  await page.keyboard.press('Escape');
  const lyrics = page.getByTestId('synced-lyrics');
  await expect(lyrics).toBeVisible();
  expect(Object.fromEntries(asked[0]!.searchParams)).toEqual({
    artist_name: 'The Beacons',
    track_name: 'Paper Lanterns',
    album_name: 'Tidewater',
    duration: '187',
  });

  const active = lyrics.locator('[aria-current="true"]');
  await lyrics.getByRole('button', { name: 'Every light is a letter' }).click();
  await expect(active).toHaveText('Every light is a letter');
  expect(await app.musicKit<number>('music.currentPlaybackTime')).toBeGreaterThan(5.8);
  await lyrics.getByRole('button', { name: 'Nobody asked them to stay' }).click();
  await expect(active).toHaveText('Nobody asked them to stay');
  await expect(active).toHaveText('Every light is a letter', { timeout: 6_000 });
  await expect(page.getByText('Lyrics from LRCLIB')).toBeAttached();

  await page.getByRole('button', { name: 'Open the full-screen player' }).click();
  const player = page.getByRole('region', { name: 'Full-screen player' });
  await expect(player.getByTestId('synced-lyrics')).toBeVisible();
  await expect(player.getByRole('button', { name: 'Paper Lanterns', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(player).toBeHidden();
  expect(app.errors).toEqual([]);
});

test('shares the lyrics of the current song with other programs, until it quits', async ({ launch }) => {
  const app = await launch();
  const shared = async () => JSON.parse(await readFile(join(app.profile, 'current-lyrics.json'), 'utf8')) as unknown;
  app.apple.lrclib = () => ({ syncedLyrics: LINES.join('\n') });
  await app.page.evaluate('window.amethyst.updateSettings({ lyrics: { useLrclib: true } })');
  await app.page.reload();
  await app.openAlbum('Tidewater');
  await app.row('Tidewater', 'Paper Lanterns').dblclick();
  await expect.poll(shared).toMatchObject({
    trackName: 'Paper Lanterns',
    artistName: 'The Beacons',
    syncedLyrics: expect.stringContaining('[00:03.000] Nobody asked them to stay') as unknown,
  });
  await app.restart();
  expect(await shared()).toBeNull();
});
