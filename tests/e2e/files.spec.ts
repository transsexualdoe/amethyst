import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import { mp3, PIXEL, put } from '../support/audio-files';
import { FakeIntiface } from '../support/fake-intiface';
import { expect, type RunningApp, test } from './support/app';

const LONG = 30;

async function putMusic(folder: string): Promise<void> {
  const album = { album: 'Night Maps', albumArtist: 'Juniper Static', artist: 'Juniper Static', genre: 'Electronic' };
  await put(join(folder, 'Night Maps/1.mp3'), mp3({ ...album, title: 'First Light', track: '1', picture: PIXEL }, LONG));
  await put(join(folder, 'Night Maps/2.mp3'), mp3({ ...album, title: 'Second Wind', track: '2' }, 2));
  await put(join(folder, 'Night Maps/3.mp3'), mp3({ ...album, title: 'Third Rail', track: '3' }, LONG));
  await put(join(folder, 'Loose Song.mp3'), mp3(null, LONG));
  await put(join(folder, 'Broken.mp3'), 'this is not music');
}

/** Answers the dialog of Windows, which tests cannot click. */
const choose = (app: RunningApp, folder: string | null) =>
  app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: path === null, filePaths: path === null ? [] : [path] })) as never;
  }, folder);

async function openWithMusic(app: RunningApp): Promise<string> {
  const folder = join(app.profile, 'My Music');
  await putMusic(folder);
  await choose(app, folder);
  await app.button('Add a Folder…').click();
  await expect(app.row('Songs', 'First Light')).toBeVisible();
  return folder;
}

test('plays music files without an Apple account', async ({ launch, discord }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  await app.button('Settings').click();
  await page.getByLabel('Application ID').fill('1234567890123456789');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await choose(app, null);
  await app.button('Add a Folder…').click();
  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  await openWithMusic(app);
  await expect(app.row('Songs', 'Loose Song')).toBeVisible();

  await app.open('Albums');
  await app.button('Night Maps, Juniper Static').click();
  await expect(page.getByRole('heading', { name: 'Night Maps' })).toBeVisible();
  await expect
    .poll(() => page.evaluate(`[...document.querySelectorAll('main img')].some((image) => image.naturalWidth === 1)`))
    .toBe(true);
  await app.row('Night Maps', 'First Light').dblclick();
  await expect(app.button('Pause')).toBeVisible();
  await expect(app.display).toContainText('First Light');
  const slider = app.display.getByRole('slider', { name: 'Position in the song' });
  await expect.poll(async () => Number(await slider.getAttribute('aria-valuenow'))).toBeGreaterThan(0.5);
  await expect.poll(() => discord.current?.details).toBe('First Light');
  expect(JSON.stringify(discord.current)).not.toContain('amethyst-files');
  expect(await page.evaluate('navigator.mediaSession.metadata?.title')).toBe('First Light');

  // Seeking works, and the next song starts by itself.
  await slider.focus();
  await page.keyboard.press('End');
  await expect(app.display).toContainText('Second Wind', { timeout: 15_000 });
  await expect(app.display).toContainText('Third Rail', { timeout: 15_000 });
  await expect(app.button('Pause')).toBeVisible();

  await app.restart();
  await expect(app.row('Songs', 'First Light')).toBeVisible();
  await app.row('Songs', 'First Light').dblclick();
  await expect(app.button('Pause')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('says what is wrong with files that cannot be played', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const folder = await openWithMusic(app);
  await app.row('Songs', 'Broken').dblclick();
  await expect(page.getByText('damaged, or in a format').first()).toBeVisible();
  await rename(join(folder, 'Loose Song.mp3'), join(folder, 'Moved.txt'));
  await app.row('Songs', 'Loose Song').dblclick();
  await expect(page.getByText('no longer in its place').first()).toBeVisible();

  await app.button('Settings').click();
  await app.button('Look Again').click();
  await expect(page.getByText('4 songs. New ones')).toBeVisible();
  await page.getByRole('button', { name: `Remove ${folder}` }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Your library lives here' })).toBeVisible();
});

test('gives the page no other files', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const folder = await openWithMusic(app);
  const status = (address: string) =>
    app.page.evaluate(`fetch(${JSON.stringify(address)}).then(({ status }) => status, () => 'refused')`);
  expect(await status('amethyst-files://song/nothing')).toBe(404);
  expect(await status(`amethyst-files://song/${encodeURIComponent(join(folder, 'Broken.mp3'))}`)).toBe(404);
  expect(await status('file:///C:/Windows/win.ini')).toBe('refused');
  // Apple's page must not see them at all.
  await app.openWebPlayer();
  expect(await app.inWebPlayer(`fetch('amethyst-files://song/x').then(() => 'answered', () => 'refused')`)).toBe('refused');
});

test('only one source plays at a time, and devices stop with files too', async ({ launch }) => {
  const intiface = await FakeIntiface.start();
  try {
    const app = await launch({ isSetUp: false });
    const { page } = app;
    await openWithMusic(app);
    await app.button('Settings').click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.getByLabel('Intiface address').fill(intiface.url);
    await page.keyboard.press('Enter');
    await dialog.getByRole('switch', { name: 'Haptic devices' }).click();
    await expect(dialog.getByText('Connected to Intiface')).toBeVisible();
    await page.keyboard.press('Escape');
    await app.button('Haptics').click();
    const panel = page.getByRole('complementary', { name: 'Haptics' });
    await panel.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Pattern' }).click();
    await panel.getByRole('group', { name: 'Pattern' }).getByRole('button', { name: 'Steady' }).click();

    await app.row('Songs', 'First Light').dblclick();
    await expect.poll(() => intiface.isMoving).toBe(true);
    await app.button('Pause').click();
    await expect.poll(() => intiface.isMoving, { intervals: [20] }).toBe(false);
    await app.button('Play').click();
    await expect.poll(() => intiface.isMoving).toBe(true);
    await app.button('Mute').click();
    await expect.poll(() => intiface.isMoving, { intervals: [20] }).toBe(false);
    await app.button('Unmute').click();

    // Starting a song on Apple's page stops the file, and the other way round.
    await app.openWebPlayer();
    await app.pressInWebPlayer('one');
    await expect(app.display).toContainText('Page Artist');
    await app.open('Songs');
    await app.row('Songs', 'First Light').dblclick();
    await expect(app.display).toContainText('First Light');
    await expect.poll(() => app.inWebPlayer('document.getElementById("sound").paused')).toBe(true);
    expect(app.errors).toEqual([]);
  } finally {
    await intiface.stop();
  }
});
