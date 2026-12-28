import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { ListeningHistory } from '@shared/listening';
import { chromium, type Page } from '@playwright/test';
import { mp3, put } from '../support/audio-files';
import { columnOf, expect, type RunningApp, test } from './support/app';
import { enablePhone } from './support/phone';

test.use({
  // On Windows, Edge can run these tests without downloading a separate Chromium.
  channel: process.platform === 'win32' && !existsSync(chromium.executablePath()) ? 'msedge' : undefined,
  viewport: { width: 390, height: 844 },
  hasTouch: true,
  isMobile: true,
});

const SECONDS = 20;
const button = (phone: Page, name: string) => phone.getByRole('button', { name, exact: true });

async function addSongs(app: RunningApp): Promise<void> {
  const folder = join(app.profile, 'Music');
  for (let number = 1; number <= 7; number += 1) {
    const tags = { title: `Gull ${number}`, artist: 'Gull', album: 'Gull Sings', genre: 'Folk' };
    await put(join(folder, `${number}.mp3`), mp3(tags, SECONDS));
  }
  await app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never;
  }, folder);
  await app.button('Choose another folder…').click();
  await expect(app.page.getByText(/^7 songs/)).toBeVisible();
}

test('songs heard on the phone count on the PC and make mixes on both', async ({ launch, page, discord }) => {
  const app = await launch({ isSetUp: false });
  await addSongs(app);
  const { address, code } = await enablePhone(app);
  await app.page.keyboard.press('Escape');
  await page.goto(`${address}/#${code}`);
  await expect(button(page, 'Play Gull 1')).toBeVisible();
  await button(page, 'Mixes').tap();
  await expect(page.getByText('No mixes yet')).toBeVisible();

  const saved = async () =>
    Object.values(JSON.parse(await readFile(join(app.profile, 'listening.json'), 'utf8').catch(() => '{}')) as ListeningHistory);
  await button(page, 'Songs').tap();
  await button(page, 'Play Gull 1').tap();
  // A song that is left before it makes a sound was not skipped.
  const seconds = () => page.evaluate<number>('document.querySelector("progress")?.value ?? 0');
  await expect.poll(seconds).toBeGreaterThan(0.5);
  await button(page, 'Next').tap();
  await expect.poll(saved).toEqual([{ plays: [], skips: 1 }]);
  await expect.poll(saved, { timeout: SECONDS * 1_000 }).toEqual([
    { plays: [], skips: 1 },
    { plays: [expect.any(Number)], skips: 0 },
  ]);
  await button(page, 'Pause').tap();

  // The open window knows at once, without a restart.
  await expect.poll(async () => (await columnOf(app.table('Songs'), 'Plays')).filter(Boolean)).toEqual(['1']);
  await app.open('Your Mixes');
  await expect(app.page.getByRole('button', { name: /^Unplayed for You,/ })).toBeVisible();
  expect(discord.current).toBeNull();
  expect(app.errors).toEqual([]);

  // The phone gets its mixes from the PC, also while the window is closed.
  await app.page.close();
  await button(page, 'Refresh library').tap();
  await button(page, 'Mixes').tap();
  await expect(button(page, 'Unplayed for You')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('mixes.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 320, height: 568 });
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(320);
  await page.screenshot({ path: test.info().outputPath('mixes-small.png'), animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, 'Unplayed for You').tap();
  await expect(button(page, 'Play Gull 3')).toBeVisible();
  await expect(button(page, 'Play Gull 2')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('mix.png'), animations: 'disabled' });
});
