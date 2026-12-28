import { join } from 'node:path';
import { mp3, put } from '../support/audio-files';
import { columnOf, expect, test } from './support/app';

test('searches Apple Music once per pause, and the library at once', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page, apple } = app;
  await page.keyboard.press('Control+f');
  await page.keyboard.type('beacons', { delay: 60 });
  await expect(page.getByRole('heading', { name: 'Results for “beacons”' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'In Your Library' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Artists' }).getByText('The Beacons')).toBeVisible();
  const searches = apple.calls('GET', '/v1/catalog/us/search');
  expect(searches.map(({ path }) => new URLSearchParams(path.split('?')[1]).get('term'))).toEqual(['beacons']);

  const songs = page.getByRole('region', { name: 'Songs' });
  await expect.poll(async () => (await columnOf(app.table('Songs'), 'Title')).length).toBe(10);
  await songs.getByRole('button', { name: 'Show All 15' }).click();
  await expect.poll(async () => (await columnOf(app.table('Songs'), 'Title')).length).toBe(15);

  await page.getByRole('region', { name: 'Artists' }).getByRole('button', { name: 'The Beacons' }).first().click();
  await expect(page.getByRole('heading', { name: 'The Beacons', level: 1 })).toBeVisible();
  await app.button('Back').click();
  await expect(page.getByRole('heading', { name: 'Results for “beacons”' })).toBeVisible();
  // Coming back shows the old results instead of asking again.
  expect(apple.calls('GET', '/v1/catalog/us/search')).toHaveLength(1);

  await page.getByRole('searchbox', { name: 'Search' }).fill('zzzz');
  await expect(page.getByText('Nothing on Apple Music matches “zzzz”', { exact: false })).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('finds songs in the library by a single character', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const folder = join(app.profile, 'My Music');
  await put(join(folder, '1.mp3'), mp3({ title: '愛', artist: 'Juniper Static' }));
  await put(join(folder, '2.mp3'), mp3({ title: 'First Light', artist: 'Juniper Static' }));
  await app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never;
  }, folder);
  await app.button('Choose another folder…').click();
  await expect(app.row('Songs', 'First Light')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search' }).fill('愛');
  await expect(app.row('In Your Library', '愛')).toBeVisible();
  await expect(app.row('In Your Library', 'First Light')).toBeHidden();
});

test('says so when the internet is gone, and tries again', async ({ launch }) => {
  const app = await launch();
  const { page, apple } = app;
  apple.isOffline = true;
  await page.getByRole('searchbox', { name: 'Search' }).fill('oriel');
  await expect(page.getByText('Apple Music cannot be reached. Check your internet connection.')).toBeVisible();
  apple.isOffline = false;
  await app.button('Try Again').click();
  await expect(page.getByRole('region', { name: 'Artists' }).getByText('Oriel')).toBeVisible();
});
