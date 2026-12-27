import { developerToken, expect, test } from './support/app';

test('asks for a developer token, explains what is wrong with it, and connects', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const field = page.getByLabel('Apple developer token');
  const connect = page.getByRole('button', { name: 'Connect', exact: true });

  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  await app.button('Connect with it').click();
  await expect(page.getByRole('heading', { name: 'Connect Amethyst to Apple Music' })).toBeVisible();
  await expect(connect).toBeDisabled();
  await field.fill('not a token');
  await expect(page.getByText(/This is not a developer token/)).toBeVisible();
  await expect(connect).toBeDisabled();
  await field.fill(developerToken({ days: -1 }));
  await expect(page.getByText(/expired/)).toBeVisible();

  await field.fill(`  "${developerToken()}"\n`);
  await expect(page.getByText('Team TEAM123456, key KEY1234567')).toBeVisible();
  await connect.click();
  await expect(page.getByRole('heading', { name: 'Listen Now' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Top Albums' }).getByText('Tidewater')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('opens after downloading Widevine on the first start', async ({ launch }) => {
  const { page, electron } = await launch({ isSetUp: false, downloadsWidevine: true });
  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  await expect.poll(() => electron.windows().length, 'the small waiting window is gone').toBe(1);
});
