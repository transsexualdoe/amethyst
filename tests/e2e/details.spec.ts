import { join } from 'node:path';
import { mp3, put } from '../support/audio-files';
import { expect, type RunningApp, test } from './support/app';

const SONG = {
  trackName: 'Glass Harbour',
  artistName: 'The Paper Lanterns',
  collectionName: 'Tidewater',
  primaryGenreName: 'Alternative',
  trackTimeMillis: 30_000,
  trackNumber: 4,
  discNumber: 1,
  releaseDate: '2014-03-01T08:00:00Z',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/found.jpg/100x100bb.jpg',
};

/** Puts songs into the stand-in for Apple's search. */
const publish = (app: RunningApp, songs: object[]) =>
  app.electron.evaluate((_electron, value) => void Object.assign(globalThis, { itunesSongs: value }), songs);
const questions = (app: RunningApp) =>
  app.electron.evaluate(() => (globalThis as unknown as { itunesRequests: { url: string; cookie: string | null }[] }).itunesRequests);

async function addMusic(app: RunningApp): Promise<void> {
  const folder = join(app.profile, 'My Music');
  await put(join(folder, '01 - Glass Harbour.mp3'), mp3(null, 30));
  await app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never;
  }, folder);
  await app.button('Choose another folder…').click();
}

test('finds the artist and other details of a file, and keeps them', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await publish(app, [SONG]);
  await addMusic(app);
  const row = app.row('Songs', 'Glass Harbour');
  await expect(row).toContainText('The Paper Lanterns');
  await expect(row).toContainText('Tidewater');
  const [question] = await questions(app);
  const url = new URL(question!.url);
  expect(url.searchParams.get('term')).toBe('Glass Harbour');
  expect([...url.searchParams.keys()].sort()).toEqual(['country', 'entity', 'lang', 'limit', 'media', 'term']);
  expect(question!.cookie).toBeNull();
  await app.open('Albums');
  await app.button('Tidewater, The Paper Lanterns').click();
  await app.row('Tidewater', 'Glass Harbour').dblclick();
  await expect(app.display).toContainText('The Paper Lanterns');
  await expect(app.button('Pause')).toBeVisible();

  await app.restart();
  await expect(app.row('Songs', 'Glass Harbour')).toContainText('The Paper Lanterns');
  expect(await questions(app)).toEqual([]);

  // Wrong details can go, also while the song plays, and do not come back by themselves.
  await app.row('Songs', 'Glass Harbour').dblclick();
  await expect(app.display).toContainText('The Paper Lanterns');
  await app.choose(app.row('Songs', 'Glass Harbour'), 'Remove Found Details');
  await expect(app.row('Songs', 'Glass Harbour')).toContainText('Unknown Artist');
  await expect(app.display).toContainText('Unknown Artist');
  await expect(app.button('Pause')).toBeVisible();
  expect(await questions(app)).toEqual([]);
  await publish(app, [SONG]);
  await app.choose(app.row('Songs', 'Glass Harbour'), 'Look Up Details');
  await expect(app.display).toContainText('The Paper Lanterns');
  expect(app.errors).toEqual([]);
});

test('sends nothing while looking up details is off', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await publish(app, [SONG]);
  await app.button('Settings').click();
  const lookUp = app.page.getByRole('switch', { name: 'Look up missing details' });
  await expect(lookUp).toBeChecked();
  await lookUp.click();
  await expect(lookUp).not.toBeChecked();
  await app.page.keyboard.press('Escape');
  await addMusic(app);
  await expect(app.row('Songs', 'Glass Harbour')).toContainText('Unknown Artist');
  await app.page.waitForTimeout(1_000);
  expect(await questions(app)).toEqual([]);

  await app.button('Settings').click();
  await lookUp.click();
  await app.page.keyboard.press('Escape');
  await expect(app.row('Songs', 'Glass Harbour')).toContainText('The Paper Lanterns');
});
