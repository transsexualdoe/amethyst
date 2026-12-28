import { join } from 'node:path';
import { mp3, put } from '../support/audio-files';
import { expect, type RunningApp, test } from './support/app';

async function openWithMusic(app: RunningApp): Promise<void> {
  const folder = join(app.profile, 'Music');
  await put(join(folder, 'First Light.mp3'), mp3({ title: 'First Light', artist: 'Juniper Static' }, 20));
  await put(join(folder, 'Second Wind.mp3'), mp3({ title: 'Second Wind', artist: 'Juniper Static' }, 20));
  await app.electron.evaluate(({ app: electron }, path) => electron.setPath('music', path), folder);
  await app.button('Use my Music folder').click();
  await expect(app.row('Songs', 'First Light')).toBeVisible();
}

const zoomOf = (app: RunningApp) =>
  app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.getZoomFactor());

test('draws everything large, and as large as chosen', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const window = await app.electron.browserWindow(page);
  await window.evaluate((it) => it.setContentSize(1400, 900));
  await expect.poll(() => zoomOf(app)).toBeCloseTo(1.15);

  await app.button('Settings').click();
  await app.button('Larger').click();
  await expect.poll(() => zoomOf(app)).toBeCloseTo(1.3);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+-');
  await expect.poll(() => zoomOf(app)).toBeCloseTo(1.15);
  await page.keyboard.press('Control+-');
  await expect.poll(() => zoomOf(app)).toBeCloseTo(1);
  await page.keyboard.press('Control+=');
  await expect.poll(() => zoomOf(app)).toBeCloseTo(1.15);

  await app.restart();
  await expect.poll(() => zoomOf(app)).toBeGreaterThan(1);
  expect(app.errors).toEqual([]);
});

test('shows what can be done, without a right-click', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  await openWithMusic(app);
  await app.button('More about Second Wind').click();
  await expect(page.getByRole('menuitem', { name: 'Add to Playlist' })).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(app.sidebar.getByRole('button', { name: 'Apple Music', exact: true })).toBeVisible();
  await expect(app.button('Settings')).toContainText('Settings');
  await expect(app.button('Lyrics')).toContainText('Lyrics');
  await expect(app.button('Up Next')).toContainText('Up Next');
  expect(app.errors).toEqual([]);
});

test('keeps the technical settings out of the way until asked for', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const dialog = app.page.getByRole('dialog', { name: 'Settings' });
  await app.button('Settings').click();
  await expect(dialog.getByRole('group', { name: 'Text size' })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: 'Haptic devices' })).toHaveCount(0);
  await expect(dialog.getByRole('switch', { name: 'Use plugins' })).toHaveCount(0);
  await expect(dialog.getByText('Application ID')).toHaveCount(0);
  await expect(dialog.getByLabel('Apple developer token')).toHaveCount(0);

  await app.button('Advanced').click();
  await expect(dialog.getByRole('switch', { name: 'Haptic devices' })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: 'Use plugins' })).toBeVisible();
  await expect(dialog.getByText('Application ID')).toBeVisible();
  await expect(dialog.getByLabel('Apple developer token')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('gives the menu of one song, or of the chosen songs it is one of', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  await openWithMusic(app);
  const goToArtist = page.getByRole('menuitem', { name: 'Go to Artist' });

  // Two songs chosen, and the button of one of them: the menu is for both.
  await app.row('Songs', 'First Light').click();
  await app.row('Songs', 'Second Wind').click({ modifiers: ['Control'] });
  await app.button('More about Second Wind').click();
  await expect(page.getByRole('menuitem', { name: 'Play Next' })).toBeVisible();
  await expect(goToArtist).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Only one chosen, and the button of the other: that other one alone.
  await app.row('Songs', 'First Light').click();
  await app.button('More about Second Wind').click();
  await expect(goToArtist).toBeVisible();
  await expect(app.row('Songs', 'Second Wind')).toHaveAttribute('aria-selected', 'true');
  await expect(app.row('Songs', 'First Light')).toHaveAttribute('aria-selected', 'false');
  expect(app.errors).toEqual([]);
});

test('says so when the Music folder is empty or missing, and offers another', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const folder = join(app.profile, 'Music');
  await app.electron.evaluate(({ app: electron }, path) => electron.setPath('music', path), folder);
  await put(join(app.profile, 'elsewhere', 'note.txt'), 'no music');
  await app.button('Use my Music folder').click();
  await expect(app.page.getByText('There is no Music folder on this PC. Choose another folder.')).toBeVisible();
  await expect(app.button('Choose another folder…')).toBeVisible();

  await put(join(folder, 'note.txt'), 'no music');
  await app.button('Use my Music folder').click();
  await expect(app.page.getByText('Your folders hold no music files that Amethyst can play.')).toBeVisible();
  await expect(app.button('Choose another folder…')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('fits Apple’s web player into the enlarged window', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const window = await app.electron.browserWindow(page);
  await window.evaluate((it) => it.setContentSize(1400, 900));
  await app.openWebPlayer();
  await expect.poll(() => zoomOf(app)).toBeCloseTo(1.15);
  const box = (await page.locator('webview').boundingBox())!;
  const [width, height] = await page.evaluate<[number, number]>('[innerWidth, innerHeight]');
  expect(box.x + box.width, 'inside the window').toBeLessThanOrEqual(width + 1);
  expect(box.y + box.height, 'inside the window').toBeLessThanOrEqual(height + 1);
  const inside = await app.inWebPlayer<number>('innerWidth');
  expect(inside, 'Apple’s page knows how much room it has').toBeLessThanOrEqual(box.width + 1);
  expect(inside).toBeGreaterThan(box.width / 1.5);
  expect(app.errors).toEqual([]);
});

