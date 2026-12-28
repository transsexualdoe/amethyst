import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Bootstrap } from '@shared/bridge';
import type { ListeningHistory } from '@shared/listening';
import { mp3, put } from '../support/audio-files';
import { columnOf, expect, type RunningApp, test } from './support/app';

const DAY = 86_400_000;
const SECONDS = 30;

/** Three artists with eight songs each. */
async function openWithMusic(app: RunningApp): Promise<void> {
  const folder = join(app.profile, 'My Music');
  for (const [artist, genre] of [['Gull', 'Folk'], ['Lark', 'Folk'], ['Anvil', 'Metal']] as const) {
    for (let number = 1; number <= 8; number += 1) {
      const title = `${artist} ${number}`;
      await put(join(folder, `${title}.mp3`), mp3({ title, artist, genre, album: `${artist} Sings` }, SECONDS));
    }
  }
  await app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never;
  }, folder);
  await app.button('Choose another folder…').click();
  await expect(app.page.getByText(/^24 songs/)).toBeVisible();
}

/** Starts the app again as if these songs had been played a few times in the last days. */
async function restartHaving(app: RunningApp, played: readonly string[]): Promise<void> {
  // Song IDs come from where the files are, so the app has to be asked for them.
  const { files } = await app.page.evaluate<Bootstrap>('window.amethyst.bootstrap()');
  const ids = new Map(files.tracks?.map(({ id, title }) => [title, id]));
  await app.stop();
  const history: ListeningHistory = {};
  for (const title of played) {
    history[ids.get(title)!] = { plays: [3, 2, 1].map((days) => Date.now() - days * DAY), skips: 0 };
  }
  await writeFile(join(app.profile, 'listening.json'), JSON.stringify(history));
  await app.start();
}

test('makes playlists from what was listened to, and keeps a copy of one', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await openWithMusic(app);
  await app.open('Your Mixes');
  await expect(app.page.getByText('Your mixes will appear here')).toBeVisible();

  const loved = ['Gull 1', 'Gull 2', 'Gull 3', 'Gull 4', 'Gull 5'];
  await restartHaving(app, loved);
  const { page } = app;
  await app.open('Your Mixes');
  const mixes = page.getByRole('list', { name: 'Your Mixes' });
  for (const title of ['On Repeat', 'Your Top Artists', 'Unplayed for You', 'Folk Mix']) {
    await expect(mixes.getByRole('button', { name: new RegExp(`^${title},`) })).toBeVisible();
  }
  await expect(mixes.getByRole('button', { name: /^Metal Mix,/ })).toBeHidden();

  await mixes.getByRole('button', { name: /^Unplayed for You,/ }).click();
  await expect(page.getByRole('heading', { name: 'Unplayed for You', level: 1 })).toBeVisible();
  const unplayed = await columnOf(app.table('Unplayed for You'), 'Title');
  expect(unplayed.length).toBeGreaterThanOrEqual(5);
  for (const title of unplayed) expect(title).toMatch(/^(Gull [678]|Lark \d)$/);

  await app.button('Back').click();
  await mixes.getByRole('button', { name: /^On Repeat,/ }).click();
  await expect.poll(async () => (await columnOf(app.table('On Repeat'), 'Title')).toSorted()).toEqual(loved);
  await app.button('Save as Playlist').click();
  await expect(page.getByText('Kept on this PC').first()).toBeVisible();
  await expect(app.sidebar.getByRole('button', { name: /^On Repeat/ })).toBeVisible();

  await app.open('Your Mixes');
  await app.button('Play On Repeat').click();
  await expect(app.button('Pause')).toBeVisible();
  await expect(app.display).toContainText('Gull');
  expect(app.errors).toEqual([]);
});

test('remembers what is played and skipped', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await openWithMusic(app);
  const saved = async (): Promise<ListeningHistory[string][]> =>
    Object.values(JSON.parse(await readFile(join(app.profile, 'listening.json'), 'utf8').catch(() => '{}')) as ListeningHistory);

  await app.row('Songs', 'Anvil 1').dblclick();
  await expect(app.display).toContainText('Anvil 1');
  // A song that is left before it makes a sound was not skipped, so it has to play first.
  const slider = app.display.getByRole('slider', { name: 'Position in the song' });
  await expect.poll(async () => Number(await slider.getAttribute('aria-valuenow'))).toBeGreaterThan(0.5);
  await app.row('Songs', 'Anvil 2').dblclick();
  await expect(app.display).toContainText('Anvil 2');
  await expect.poll(saved).toEqual([{ plays: [], skips: 1 }]);
  // Half of the second song has to be heard.
  await expect.poll(saved, { timeout: SECONDS * 1_000 }).toEqual([
    { plays: [], skips: 1 },
    { plays: [expect.any(Number)], skips: 0 },
  ]);
  expect(app.errors).toEqual([]);
});
