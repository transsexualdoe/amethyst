import { existsSync } from 'node:fs';
import { chromium, type Page } from '@playwright/test';
import { createPlaylist } from '../../src/shared/local-playlists';
import type { Track } from '../../src/shared/track';
import { expect, type RunningApp, test } from './support/app';
import { addPhoneMusic, enablePhone } from './support/phone';

const size = { width: 390, height: 844 };
const small = { width: 320, height: 568 };

test.use({
  // On Windows, Edge can run these tests without downloading a separate Chromium.
  channel: process.platform === 'win32' && !existsSync(chromium.executablePath()) ? 'msedge' : undefined,
  viewport: size,
  hasTouch: true,
  isMobile: true,
  screenshot: 'only-on-failure',
});

const button = (phone: Page, name: string) => phone.getByRole('button', { name, exact: true });

async function checkView(phone: Page, name: string): Promise<void> {
  await phone.screenshot({ path: test.info().outputPath(`${name}.png`), animations: 'disabled' });
  await phone.setViewportSize(small);
  expect(await phone.evaluate('document.documentElement.scrollWidth'), name).toBeLessThanOrEqual(small.width);
  await phone.setViewportSize(size);
}

/** One local track and one Apple Music entry, without signing in to Apple. */
async function addMixedPlaylist(app: RunningApp): Promise<void> {
  const tracks = await app.page.evaluate<Track[]>('window.amethyst.bootstrap().then(({ files }) => files.tracks)');
  const local = tracks.find((track) => track.title === 'Second Wind')!;
  const playlists = createPlaylist([], {
    id: 'drive',
    name: 'Evening Drive',
    now: new Date().toISOString(),
    tracks: [local, { ...local, id: '1234', source: 'catalog', title: 'Distant Shores' }],
  });
  await app.page.evaluate(`window.amethyst.savePlaylists(${JSON.stringify(playlists)})`);
}

test('the QR link pairs once, then the phone searches and browses the PC library', async ({ launch, page }) => {
  const app = await launch({ isSetUp: false });
  await addPhoneMusic(app);
  await addMixedPlaylist(app);
  const { address, code } = await enablePhone(app);
  await page.goto(`${address}/#${code}`);
  const first = button(page, 'Play First Light');
  await expect(first).toBeVisible();
  await expect(page).toHaveURL(`${address}/`);
  expect(await page.evaluate('typeof window.amethyst')).toBe('undefined');
  await page.reload();
  await expect(first).toBeVisible();
  await expect.poll(() => page.evaluate('[...document.images].some(img => img.src.includes("/cover/") && img.naturalWidth)')).toBe(true);
  await checkView(page, 'songs');

  const search = page.getByRole('searchbox', { name: 'Search' });
  await search.fill('wind');
  await expect(button(page, 'Play Second Wind')).toBeVisible();
  await expect(first).toBeHidden();
  await checkView(page, 'search');
  await search.fill('');
  await expect(first).toBeVisible();

  await button(page, 'Albums').tap();
  await expect(button(page, 'Night Maps')).toBeVisible();
  await checkView(page, 'albums');
  await button(page, 'Night Maps').tap();
  await expect(first).toBeVisible();
  await expect(button(page, 'Play Third Rail')).toBeVisible();
  await checkView(page, 'album');
  await button(page, 'Back to Albums').tap();
  await button(page, 'Artists').tap();
  await expect(button(page, 'Juniper Static')).toBeVisible();
  await checkView(page, 'artists');
  await button(page, 'Juniper Static').tap();
  await expect(first).toBeVisible();
  await checkView(page, 'artist');
  await button(page, 'Back to Artists').tap();
  await button(page, 'Playlists').tap();
  await expect(button(page, 'Evening Drive')).toBeVisible();
  await checkView(page, 'playlists');
  await button(page, 'Evening Drive').tap();
  await expect(page.getByText('1 song left out')).toBeVisible();
  await expect(button(page, 'Play Second Wind')).toBeVisible();
  await expect(page.getByText('Distant Shores')).toBeHidden();
  await expect(first).toBeHidden();
  await checkView(page, 'playlist');
});

test('a wrong code can be retried and removing the phone returns it to pairing', async ({ launch, page }) => {
  const app = await launch({ isSetUp: false });
  await addPhoneMusic(app);
  const { address, code } = await enablePhone(app);
  await page.goto(address);
  const field = page.getByRole('textbox', { name: 'Pairing code' });
  await expect(field).toBeVisible();
  await checkView(page, 'pair');
  await field.fill(code === 'AAAAAAAA' ? 'BBBBBBBB' : 'AAAAAAAA');
  await button(page, 'Pair').tap();
  await expect(page.getByText(/code is wrong or has expired/i)).toBeVisible();
  await field.fill(code);
  await button(page, 'Pair').tap();
  await button(page, 'Play First Light').tap();
  await expect(button(page, 'Pause')).toBeVisible();

  const settings = app.page.getByRole('region', { name: 'Phone access' });
  const remove = settings.getByRole('button', { name: 'Remove', exact: true });
  await remove.click();
  await expect(remove).toBeHidden();
  const denied = page.waitForResponse(`${address}/library`);
  await button(page, 'Refresh library').tap();
  expect((await denied).status()).toBe(401);
  await expect(field).toBeVisible();
  await expect(page.getByText('First Light')).toBeHidden();
  await expect(page.locator('audio')).toHaveJSProperty('paused', true);
});

test('the phone seeks, plays the next song on its own and keeps a separate queue', async ({ launch, page, discord }) => {
  const app = await launch({ isSetUp: false });
  await addPhoneMusic(app);
  const { address, code } = await enablePhone(app);
  await app.page.keyboard.press('Escape');
  await page.goto(`${address}/#${code}`);
  await button(page, 'Albums').tap();
  await button(page, 'Night Maps').tap();
  await button(page, 'Play First Light').tap();
  const position = () => page.evaluate<number>('document.querySelector("audio").currentTime');
  await expect.poll(position).toBeGreaterThan(0.25);
  await checkView(page, 'mini-player');
  await button(page, 'Now playing').tap();
  const player = page.getByRole('dialog');
  await expect(player.getByRole('heading', { name: 'First Light' })).toBeVisible();
  await checkView(page, 'player');
  const seek = player.getByRole('slider', { name: 'Seek' });
  await seek.tap();
  await expect.poll(position).toBeGreaterThan(10);
  await seek.press('End');
  await expect(player.getByRole('heading', { name: 'Second Wind' })).toBeVisible();
  await expect(player.getByRole('heading', { name: 'Third Rail' })).toBeVisible();
  await expect.poll(position).toBeGreaterThan(0.25);
  expect(await page.evaluate('navigator.mediaSession.metadata?.title')).toBe('Third Rail');
  await player.getByRole('button', { name: 'Queue', exact: true }).tap();
  await expect(player.getByText('First Light')).toBeVisible();
  await checkView(page, 'queue');
  await expect(app.display).not.toContainText('Third Rail');
  expect(discord.current).toBeNull();
});
