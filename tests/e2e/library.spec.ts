import { columnOf, expect, test } from './support/app';
import { createWorld } from './support/music';

test('the column browser narrows the songs and keeps to its own space', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page } = app;
  await app.open('Songs');
  const songs = app.table('Songs');
  const list = (name: string) => page.getByRole('listbox', { name });
  await expect(page.getByText('80 songs, 4 hours, 52 minutes')).toBeVisible();

  const { y: top } = (await songs.boundingBox())!;
  for (const name of ['Genre', 'Artist', 'Album']) {
    const box = (await list(name).boundingBox())!;
    expect(box.y + box.height, `${name} ends above the songs`).toBeLessThanOrEqual(top);
  }

  await list('Genre').getByRole('option', { name: 'Folk' }).click();
  await expect(list('Artist').getByRole('option')).toHaveText(['All (1 Artist)', 'Ada Quill12']);
  await expect(page.getByText(/^12 songs/)).toBeVisible();
  await list('Album').getByRole('option', { name: 'Field Notes' }).click();
  await expect.poll(() => columnOf(songs, 'Title')).toEqual(['Hedgerow', 'The Surveyor', 'Bramble Tea', 'Milk and Iron', 'Lantern Parade']);

  // Another genre makes the album impossible, so that choice goes.
  await list('Genre').focus();
  await page.keyboard.press('ArrowDown');
  await expect(list('Genre').getByRole('option', { selected: true })).toHaveText('Jazz6');
  await expect(page.getByText(/^6 songs/)).toBeVisible();

  await page.getByRole('searchbox', { name: 'Filter songs' }).fill('umbrella');
  await expect.poll(() => columnOf(songs, 'Title')).toEqual(['The Umbrella Waltz']);
  expect(app.errors).toEqual([]);
});

test('sorts by any column and remembers it after a restart', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  await app.open('Songs');
  const heading = (name: string) => app.table('Songs').getByRole('columnheader', { name });
  const firstTitles = async () => (await columnOf(app.table('Songs'), 'Title')).slice(0, 4);

  await expect(heading('Artist')).toHaveAttribute('aria-sort', 'ascending');
  await heading('Title').getByRole('button').click();
  await expect.poll(firstTitles).toEqual(['Afterimage', 'Aperture', 'Blue Shift', 'Bramble Tea']);
  await heading('Title').getByRole('button').click();
  await expect.poll(firstTitles).toEqual(['Zodiacal', 'Zero Sum', 'Wren', 'What the River Kept']);

  await heading('Time').getByRole('button').click();
  const seconds = (await columnOf(app.table('Songs'), 'Time')).map((text) => {
    const [minutes, rest] = text.split(':').map(Number);
    return minutes! * 60 + rest!;
  });
  expect(seconds.length).toBeGreaterThan(10);
  expect(seconds).toEqual(seconds.toSorted((a, b) => a - b));

  await heading('Date Added').getByRole('button').click();
  await expect(heading('Date Added')).toHaveAttribute('aria-sort', 'descending');
  await expect.poll(async () => (await columnOf(app.table('Songs'), 'Album'))[0]).toBe('Tidewater');

  await app.restart();
  await app.open('Songs');
  await expect(heading('Date Added')).toHaveAttribute('aria-sort', 'descending');
});

test('selects songs with the mouse and the keyboard, and plays the selection', async ({ launch }) => {
  const app = await launch({ isSignedIn: true, world: createWorld({ hasLibraryPreviews: true }) });
  const { page } = app;
  await app.open('Songs');
  const chosen = app.table('Songs').locator('[data-row][aria-selected="true"]');

  await app.row('Songs', 'Hedgerow').click();
  await expect(chosen).toHaveCount(1);
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('Shift+ArrowDown');
  await expect(chosen).toHaveCount(3);
  await app.row('Songs', 'Wren').click({ modifiers: ['ControlOrMeta'] });
  await expect(chosen).toHaveCount(4);

  await app.choose(app.row('Songs', 'Wren'), 'Play');
  await expect(app.display).toContainText('Hedgerow');
  expect(await app.queued()).toEqual(['Hedgerow', 'The Surveyor', 'Bramble Tea', 'Wren']);

  await app.row('Songs', 'Copper Kettle').click();
  await page.keyboard.press('Enter');
  await expect(app.display).toContainText('Copper Kettle');
});

test('shows albums as covers or as a list of songs', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page } = app;
  await app.open('Songs');
  await app.button('Show album covers').click();
  await expect(app.table('Songs')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Tidewater/ })).toBeVisible();

  await app.open('Albums');
  await expect(page.getByText('12 albums')).toBeVisible();
  await app.button('Show songs in a list').click();
  await expect(app.table('Songs by album')).toBeVisible();
});

test('stays quick with ten thousand songs', async ({ launch }) => {
  const app = await launch({ isSignedIn: true, world: createWorld({ copies: 125 }) });
  const { page } = app;
  await app.open('Songs');
  await expect(page.getByText(/^10,000 songs/)).toBeVisible({ timeout: 30_000 });
  const songs = app.table('Songs');
  expect(await songs.locator('[data-row]').count()).toBeLessThan(60);

  const started = Date.now();
  await songs.getByRole('columnheader', { name: 'Title' }).getByRole('button').click();
  await expect.poll(async () => (await columnOf(songs, 'Title'))[0]).toBe('Afterimage');
  expect(Date.now() - started).toBeLessThan(2_000);

  await app.row('Songs', 'Afterimage').first().click();
  await page.keyboard.press('End');
  await expect(app.row('Songs', 'Zodiacal').last()).toBeInViewport();
  await expect(songs.locator('[aria-rowindex="10001"]')).toHaveAttribute('aria-selected', 'true');
  expect(await songs.locator('[data-row]').count()).toBeLessThan(60);
});

test('shuffles all songs, or only those that the filter shows', async ({ launch }) => {
  const app = await launch({ isSignedIn: true, world: createWorld({ hasLibraryPreviews: true }) });
  const { page } = app;
  await app.open('Songs');
  await app.button('Shuffle All').click();
  await expect(app.button('Shuffle').first()).toHaveAttribute('aria-pressed', 'true');
  await expect(app.button('Pause').first()).toBeVisible();
  await app.button('Up Next').click();
  await expect(page.getByText('79 songs coming up')).toBeVisible();

  await page.getByRole('searchbox', { name: 'Filter songs' }).fill('umbrella');
  await expect(page.getByText(/^1 song,/)).toBeVisible();
  await app.button('Shuffle All').click();
  await expect(app.display).toContainText('The Umbrella Waltz');
  await page.getByRole('searchbox', { name: 'Filter songs' }).fill('no such song');
  await expect(app.button('Shuffle All')).toBeDisabled();
});
