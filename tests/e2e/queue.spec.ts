import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/app';

const comingUp = (page: Page) => page.getByRole('list', { name: 'Coming up' }).getByRole('listitem');
const titles = async (page: Page) =>
  (await comingUp(page).allInnerTexts()).map((text) => text.split('\n')[0]!);

async function drag(page: Page, from: Locator, to: Locator): Promise<void> {
  const [start, end] = [(await from.boundingBox())!, (await to.boundingBox())!];
  await page.mouse.move(start.x + 80, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + 80, end.y + end.height / 2, { steps: 12 });
  await page.waitForTimeout(250);
  await page.mouse.up();
}

test('reorders, removes and clears what is coming up', async ({ launch }) => {
  const app = await launch();
  const { page } = app;
  await app.openAlbum('Tidewater');
  await app.row('Tidewater', 'Paper Lanterns').dblclick();
  await app.button('Up Next').click();
  await expect(page.getByText('7 songs coming up')).toBeVisible();
  await expect(app.button('Pause')).toBeVisible();

  await drag(page, comingUp(page).filter({ hasText: 'Undertow' }), comingUp(page).filter({ hasText: 'Slow Harbour' }));
  const reordered = [
    'Undertow',
    'Slow Harbour',
    'Every Other Window',
    'Saltlight',
    'The Long Way Round',
    'Postcards from the Pier',
    'Ferry Lights',
  ];
  await expect.poll(() => titles(page)).toEqual(reordered);
  expect(await app.queued()).toEqual(['Paper Lanterns', ...reordered]);

  await comingUp(page).filter({ hasText: 'Saltlight' }).hover();
  await comingUp(page).filter({ hasText: 'Saltlight' }).getByRole('button', { name: 'Remove from Up Next' }).click();
  await expect(page.getByText('6 songs coming up')).toBeVisible();
  await app.choose(comingUp(page).filter({ hasText: 'Ferry Lights' }), 'Play Next');
  await expect.poll(async () => (await titles(page))[0]).toBe('Ferry Lights');

  await app.button('Next').click();
  await expect(app.display).toContainText('Ferry Lights');
  expect((await app.queued()).slice(0, 3)).toEqual(['Ferry Lights', 'Undertow', 'Slow Harbour']);

  await app.button('Clear').click();
  await expect(comingUp(page)).toHaveCount(0);
  expect(await app.queued()).toEqual(['Ferry Lights']);
  await expect(app.button('Pause')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('moves songs with the keyboard', async ({ launch }) => {
  const app = await launch();
  const { page } = app;
  await app.openAlbum('Field Notes');
  await app.row('Field Notes', 'Hedgerow').dblclick();
  await app.button('Up Next').click();
  await expect(comingUp(page)).toHaveCount(4);

  await page.getByRole('button', { name: 'The Surveyor by Ada Quill' }).focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(150);
  await page.keyboard.press('Space');
  await expect.poll(() => titles(page)).toEqual(['Bramble Tea', 'The Surveyor', 'Milk and Iron', 'Lantern Parade']);
  // Space was meant for the row, so the music goes on.
  await expect(app.button('Pause')).toBeVisible();

  await page.getByRole('button', { name: 'Milk and Iron by Ada Quill' }).focus();
  await page.keyboard.press('Enter');
  await expect(app.display).toContainText('Milk and Iron');
});

test('adds songs from anywhere to the top or the end', async ({ launch }) => {
  const app = await launch();
  const { page } = app;
  await app.openAlbum('Field Notes');
  await app.row('Field Notes', 'Milk and Iron').dblclick();
  await app.open('Browse');
  await app.choose(app.row('Top Songs', 'Violet Hour'), 'Play Next');
  await expect(page.getByText('1 song added to the top of Up Next')).toBeVisible();
  await app.choose(app.row('Top Songs', 'Halogen'), 'Play Last');
  await expect.poll(() => app.queued()).toEqual(['Milk and Iron', 'Violet Hour', 'Lantern Parade', 'Halogen']);

  const tile = page.getByRole('region', { name: 'Top Albums' }).getByRole('button', { name: 'Cathedral of Leaves' }).first();
  await app.choose(tile, 'Play Last');
  await expect.poll(async () => (await app.queued()).length).toBe(9);
});
