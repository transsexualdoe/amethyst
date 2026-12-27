import { expect, test } from './support/app';

test('plays stations, which choose their own songs', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page, apple } = app;
  await app.open('Radio');
  await expect(page.getByRole('region', { name: 'Live Now' }).getByText('Amethyst Hits')).toBeVisible();
  const mine = page.getByRole('region', { name: 'Your Stations' });
  await mine.getByRole('button', { name: 'Folk Station' }).first().hover();
  await mine.getByRole('button', { name: 'Play Folk Station' }).click();
  await expect(app.display).toContainText('Harbour');
  await expect(app.button('Pause')).toBeVisible();
  expect(apple.calls('POST', '/v1/me/stations/next-tracks/ra.2').length).toBeGreaterThan(0);

  await app.button('Up Next').click();
  await expect(page.getByText('The station chooses what comes next.')).toBeVisible();
  await app.button('Next').click();
  await expect(app.display).toContainText('Orchard in Winter');

  // Back to an ordinary queue.
  await app.open('Browse');
  await app.row('Top Songs', 'Paper Lanterns').dblclick();
  await expect(app.display).toContainText('Paper Lanterns');
  await expect(page.getByText('19 songs coming up')).toBeVisible();
});
