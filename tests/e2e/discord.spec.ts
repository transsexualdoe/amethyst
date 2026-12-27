import { BUILT_IN_DISCORD_ID } from '../../src/shared/discord';
import { FakeDiscord } from '../support/fake-discord';
import { expect, type RunningApp, test } from './support/app';

const OWN_ID = '1234567890123456789';

test('shares nothing until the question at the first start is answered with yes', async ({ launch, discord }) => {
  const app = await launch({ isSetUp: false, isNew: true });
  const question = () => app.page.getByRole('dialog', { name: 'Show your music on Discord?' });
  await expect(question()).toBeVisible();
  await expect(question().getByRole('button', { name: 'No Thanks' })).toBeFocused();
  await app.page.waitForTimeout(1_000);
  expect(discord.clientIds).toEqual([]);

  // Quitting is no answer, so it asks again.
  await app.restart();
  await expect(question()).toBeVisible();
  expect(discord.clientIds).toEqual([]);

  await app.button('Show on Discord').click();
  await expect(question()).toBeHidden();
  await expect.poll(() => discord.clientIds).toEqual([BUILT_IN_DISCORD_ID]);
  await app.restart();
  await expect.poll(() => discord.clientIds).toEqual([BUILT_IN_DISCORD_ID, BUILT_IN_DISCORD_ID]);
  await expect(question()).toBeHidden();
  expect(app.errors).toEqual([]);
});

for (const [name, answer] of Object.entries<(app: RunningApp) => Promise<void>>({
  'No Thanks': (app) => app.button('No Thanks').click(),
  Escape: (app) => app.page.keyboard.press('Escape'),
})) {
  test(`takes ${name} as a no, and does not ask again`, async ({ launch, discord }) => {
    const app = await launch({ isSetUp: false, isNew: true });
    const question = () => app.page.getByRole('dialog', { name: 'Show your music on Discord?' });
    await expect(question()).toBeVisible();
    await answer(app);
    await expect(question()).toBeHidden();
    await app.restart();
    await app.button('Settings').click();
    const toggle = app.page.getByRole('switch', { name: 'Show what I’m listening to' });
    await expect(toggle).not.toBeChecked();
    await expect(question()).toBeHidden();
    expect(discord.clientIds).toEqual([]);

    // It can still be turned on there.
    await toggle.click();
    await expect.poll(() => discord.clientIds).toEqual([BUILT_IN_DISCORD_ID]);
  });
}

test('asks before the built-in application ID is changed', async ({ launch, discord }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const settings = page.getByRole('dialog', { name: 'Settings' });
  const warning = page.getByRole('dialog', { name: 'Change the application ID?' });
  const field = page.getByRole('textbox', { name: 'Application ID' });
  const status = settings.getByRole('region', { name: 'Discord' }).getByRole('status');
  await app.button('Settings').click();
  await expect(status).toHaveText('Connected as listener');
  await expect(settings.getByText(BUILT_IN_DISCORD_ID)).toBeVisible();
  await expect(field).toBeHidden();
  await expect(app.button('Use Amethyst’s')).toBeHidden();

  // Backing out in any way leaves everything as it was.
  await app.button('Change…').click();
  await expect(warning.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(warning).toBeHidden();
  await app.button('Change…').click();
  await page.keyboard.press('Escape');
  await expect(warning).toBeHidden();
  await expect(settings).toBeVisible();
  await expect(field).toBeHidden();
  expect(discord.clientIds).toEqual([BUILT_IN_DISCORD_ID]);

  await app.button('Change…').click();
  await app.button('Change Anyway').click();
  await expect(field).toBeFocused();
  await field.fill(OWN_ID);
  await page.keyboard.press('Enter');
  await expect(field).toBeHidden();
  await expect(settings.getByText(OWN_ID)).toBeVisible();
  await expect.poll(() => discord.clientIds).toEqual([BUILT_IN_DISCORD_ID, OWN_ID]);

  // The way back needs no warning.
  await app.button('Use Amethyst’s').click();
  await expect(settings.getByText(BUILT_IN_DISCORD_ID)).toBeVisible();
  await expect.poll(() => discord.clientIds).toEqual([BUILT_IN_DISCORD_ID, OWN_ID, BUILT_IN_DISCORD_ID]);
  await expect(status).toHaveText('Connected as listener');
  expect(app.errors).toEqual([]);
});

test('shows the song on Discord while it plays', async ({ launch, discord }) => {
  const app = await launch();
  const { page } = app;
  const status = page.getByRole('dialog').getByRole('region', { name: 'Discord' }).getByRole('status');
  await app.button('Settings').click();
  await expect(status).toHaveText('Connected as listener');
  expect(discord.clientIds).toEqual([BUILT_IN_DISCORD_ID]);
  await page.keyboard.press('Escape');

  await app.openAlbum('Neon Cartography');
  await app.row('Neon Cartography', 'Gridlines').dblclick();
  await expect.poll(() => discord.current?.details).toBe('Gridlines');
  const { current } = discord;
  expect(current).toMatchObject({
    type: 2,
    details: 'Gridlines',
    state: 'Juniper Static',
    assets: {
      large_image: 'https://is1-ssl.mzstatic.com/image/thumb/amethyst-tests/album-2/512x512bb.jpg',
      large_text: 'Neon Cartography',
    },
  });
  const { start, end } = current!.timestamps!;
  expect(Math.abs(start! - Date.now())).toBeLessThan(10_000);
  expect(end! - start!).toBe(30_000);

  await app.button('Pause').click();
  await expect.poll(() => discord.current?.state).toBe('Paused • Juniper Static');
  expect(discord.current!.timestamps).toBeUndefined();
  await app.button('Next').click();
  await expect.poll(() => discord.current?.details, { timeout: 12_000 }).toBe('Violet Hour');

  await app.button('Settings').click();
  await page.getByRole('switch', { name: 'Show what I’m listening to' }).click();
  await expect(status).toHaveText('Off');
  await expect.poll(() => discord.connections).toBe(0);
  await page.getByRole('switch', { name: 'Show what I’m listening to' }).click();
  await expect(status).toHaveText('Connected as listener');
  await expect.poll(() => discord.current?.details).toBe('Violet Hour');
});

test('waits for Discord, and connects by itself when it starts', async ({ launch, discord }) => {
  await discord.stop();
  const app = await launch();
  const status = app.page.getByRole('dialog').getByRole('region', { name: 'Discord' }).getByRole('status');
  await app.button('Settings').click();
  await expect(status).toContainText('Discord is not running');

  const started = await FakeDiscord.start(discord.path);
  await app.button('Try Again').click();
  await expect(status).toHaveText('Connected as listener');
  await started.stop();
  await expect(status).toContainText('Discord is not running');

  const refusing = await FakeDiscord.start(discord.path);
  refusing.invalidClientIds.add(BUILT_IN_DISCORD_ID);
  await app.button('Try Again').click();
  await expect(status).toHaveAttribute('data-state', 'rejected');
  await refusing.stop();
});
