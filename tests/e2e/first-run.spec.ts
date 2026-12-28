import { join } from 'node:path';
import { mp3, put } from '../support/audio-files';
import { developerToken, expect, test } from './support/app';

test('asks for a developer token, explains what is wrong with it, and connects', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const field = page.getByLabel('Apple developer token');
  const connect = page.getByRole('button', { name: 'Save and Connect', exact: true });

  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  // The token is for developers, so the first screen says nothing about it.
  await expect(page.getByText(/developer token/)).toHaveCount(0);
  await app.openAdvancedSettings();
  await expect(connect).toBeDisabled();
  await field.fill('not a token');
  await expect(page.getByText(/This is not a developer token/)).toBeVisible();
  await expect(connect).toBeDisabled();
  await field.fill(developerToken({ days: -1 }));
  await expect(page.getByText(/expired/)).toBeVisible();

  await field.fill(`  "${developerToken()}"\n`);
  await expect(page.getByText('Team TEAM123456, key KEY1234567')).toBeVisible();
  await connect.click();
  await expect(app.sidebar.getByRole('button', { name: 'Listen Now' })).toBeVisible();
  await page.keyboard.press('Escape');
  await app.open('Listen Now');
  await expect(page.getByRole('heading', { name: 'Listen Now' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Top Albums' }).getByText('Tidewater')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('opens after downloading Widevine on the first start', async ({ launch }) => {
  const { page, electron } = await launch({ isSetUp: false, downloadsWidevine: true });
  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  await expect.poll(() => electron.windows().length, 'the small waiting window is gone').toBe(1);
});

test('adds the Music folder of Windows in one click', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const folder = join(app.profile, 'Music');
  await put(join(folder, 'Loose Song.mp3'), mp3(null, 5));
  await app.electron.evaluate(({ app: electron }, path) => electron.setPath('music', path), folder);
  await app.button('Use my Music folder').click();
  await expect(app.row('Songs', 'Loose Song')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('does not ask about Discord on a PC without it', async ({ launch }) => {
  const app = await launch({ isSetUp: false, isNew: true, hasDiscord: false });
  await expect(app.page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  await expect(app.page.getByRole('dialog')).toHaveCount(0);
});
