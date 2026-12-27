import { FakeDiscord } from '../support/fake-discord';
import { expect, test } from './support/app';

const CLIENT_ID = '1234567890123456789';

test('shows the song on Discord while it plays', async ({ launch, discord }) => {
  const app = await launch();
  const { page } = app;
  const status = page.getByRole('dialog').getByRole('region', { name: 'Discord' }).getByRole('status');
  await app.button('Settings').click();
  await expect(status).toHaveText('Enter your Application ID to connect');
  await page.getByLabel('Application ID').fill(CLIENT_ID);
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Connected as listener');
  expect(discord.clientIds).toEqual([CLIENT_ID]);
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
  await app.page.getByLabel('Application ID').fill(CLIENT_ID);
  await app.page.keyboard.press('Enter');
  await expect(status).toContainText('Discord is not running');

  const started = await FakeDiscord.start(discord.path);
  await app.button('Try Again').click();
  await expect(status).toHaveText('Connected as listener');
  await started.stop();
  await expect(status).toContainText('Discord is not running');

  const refusing = await FakeDiscord.start(discord.path);
  refusing.invalidClientIds.add(CLIENT_ID);
  await app.button('Try Again').click();
  await expect(status).toHaveAttribute('data-state', 'rejected');
  await refusing.stop();
});
