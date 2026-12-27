import { expect, test } from './support/app';

const SMALLEST = { width: 980, height: 600 };

test('everything stays usable in the smallest window', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page } = app;
  await app.resize(SMALLEST.width, SMALLEST.height);
  await app.open('Browse');
  await app.row('Top Songs', 'Violet Hour').dblclick();
  await expect(app.button('Pause')).toBeVisible();
  await app.button('Up Next').click();

  const position = (await app.display.getByRole('slider').boundingBox())!;
  expect(position.width, 'the position can be dragged').toBeGreaterThan(80);
  const title = app.display.getByRole('button', { name: 'Violet Hour' });
  expect(await title.evaluate((element) => element.scrollWidth - element.clientWidth), 'the title fits').toBeLessThanOrEqual(0);
  const upNext = (await app.button('Up Next').boundingBox())!;
  expect(upNext.x + upNext.width, 'the window buttons cover nothing').toBeLessThanOrEqual(SMALLEST.width - 138);

  await app.open('Songs');
  const heading = page.getByRole('heading', { name: 'Songs', level: 1 });
  expect(await heading.evaluate((element) => element.scrollWidth - element.clientWidth), 'the heading fits').toBeLessThanOrEqual(0);
  const detail = (await page.getByText(/^80 songs/).boundingBox())!;
  expect(detail.height, 'the detail takes one line').toBeLessThan(25);

  await app.button('Open the full-screen player').click();
  const player = page.getByRole('region', { name: 'Full-screen player' });
  await page.waitForTimeout(400);
  for (const control of [player.getByRole('button', { name: 'Next' }), player.getByRole('slider', { name: 'Volume' })]) {
    const box = (await control.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(SMALLEST.height);
  }
});
