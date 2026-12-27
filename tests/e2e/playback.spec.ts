import { columnOf, expect, test } from './support/app';

test('plays, pauses, skips and seeks', async ({ launch }) => {
  const app = await launch();
  const { page, display } = app;
  await app.openAlbum('Neon Cartography');
  await page.getByRole('main').getByRole('button', { name: 'Play', exact: true }).click();

  await expect(display).toContainText('Gridlines');
  await expect(display).toContainText('PREVIEW');
  await expect(app.button('Pause')).toBeVisible();
  await expect.poll(() => app.musicKit<number>('music.currentPlaybackTime')).toBeGreaterThan(0.5);
  await expect(app.row('Neon Cartography', 'Gridlines')).toHaveAttribute('aria-current', 'true');

  await app.button('Next').click();
  await expect(display).toContainText('Violet Hour');
  await app.button('Previous').click();
  await expect(display).toContainText('Gridlines');

  const position = display.getByRole('slider', { name: 'Position in the song' });
  const { x, y, width, height } = (await position.boundingBox())!;
  await page.mouse.move(x + 5, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2, y + height / 2, { steps: 4 });
  await expect(position).toHaveAttribute('data-dragging', 'true');
  await page.mouse.up();
  await expect.poll(() => app.musicKit<number>('music.currentPlaybackTime')).toBeGreaterThan(14.5);
  expect(await app.musicKit<number>('music.currentPlaybackTime')).toBeLessThan(18);

  await app.button('Pause').click();
  await expect(app.button('Play').first()).toBeVisible();
  const stopped = await app.musicKit<number>('music.currentPlaybackTime');
  await page.waitForTimeout(400);
  expect(await app.musicKit<number>('music.currentPlaybackTime')).toBe(stopped);
  expect(app.errors).toEqual([]);
  expect(app.apple.blocked).toEqual([]);
});

test('goes from song to song without a flicker, counts plays, and stops at the end', async ({ launch }) => {
  const app = await launch({ previewSeconds: 3 });
  const { page, display } = app;
  await app.openAlbum('Field Notes');
  await app.row('Field Notes', 'Milk and Iron').dblclick();
  await expect(app.button('Pause')).toBeVisible();
  await page.evaluate(`(() => {
    window.seen = [];
    const bar = document.querySelector('header');
    const button = () => bar.querySelector('[aria-label="Play"], [aria-label="Pause"]').ariaLabel;
    const song = () => bar.querySelector('[aria-label="Now playing"]').innerText.split('\\n')[0];
    const look = () => {
      const now = song() + ': ' + button();
      if (window.seen.at(-1) !== now) window.seen.push(now);
    };
    look();
    new MutationObserver(look).observe(bar, { attributes: true, childList: true, characterData: true, subtree: true });
  })()`);

  await expect(display).toContainText('Lantern Parade', { timeout: 12_000 });
  await expect(page.getByRole('main').getByText('Nothing is playing')).toBeHidden();
  await expect(app.button('Pause')).toBeHidden({ timeout: 12_000 });
  const seen = await page.evaluate<string[]>('window.seen');
  expect(seen.slice(0, 2)).toEqual(['Milk and Iron: Pause', 'Lantern Parade: Pause']);
  expect(seen.length).toBeLessThanOrEqual(4);
  await expect.poll(() => columnOf(app.table('Field Notes'), 'Plays')).toEqual(['', '', '', '1', '1']);

  // Plays are kept on this computer.
  await app.restart();
  await app.openAlbum('Field Notes');
  await expect.poll(() => columnOf(app.table('Field Notes'), 'Plays')).toEqual(['', '', '', '1', '1']);
});

test('repeats and shuffles', async ({ launch }) => {
  const app = await launch({ previewSeconds: 3 });
  const { page, display } = app;
  await app.openAlbum('Field Notes');
  await app.row('Field Notes', 'Lantern Parade').dblclick();
  await expect(display).toContainText('Lantern Parade');

  await app.button('Repeat: off').click();
  await app.button('Repeat: all').click();
  await expect(app.button('Repeat: one song')).toBeVisible();
  await expect.poll(() => app.musicKit<number>('music.currentPlaybackTime')).toBeGreaterThan(2);
  await expect.poll(() => app.musicKit<number>('music.currentPlaybackTime')).toBeLessThan(1);
  await expect(display).toContainText('Lantern Parade');

  await app.button('Repeat: one song').click();
  await app.button('Repeat: off').click();
  await expect(display).toContainText('Hedgerow', { timeout: 10_000 });

  await app.button('Repeat: all').click();
  await app.button('Shuffle').first().click();
  await expect(app.button('Shuffle').first()).toHaveAttribute('aria-pressed', 'true');
  expect((await app.queued()).toSorted()).toEqual(['Bramble Tea', 'Hedgerow', 'Lantern Parade', 'Milk and Iron', 'The Surveyor']);
  await app.button('Shuffle').first().click();
  expect(await page.evaluate<string[]>('MusicKit.getInstance().queue.items.map((item) => item.title)')).toEqual([
    'Hedgerow',
    'The Surveyor',
    'Bramble Tea',
    'Milk and Iron',
    'Lantern Parade',
  ]);
});

test('changes the volume, mutes, and remembers both', async ({ launch }) => {
  const app = await launch();
  const slider = () => app.page.getByRole('banner').getByRole('slider', { name: 'Volume' });
  const volume = () => app.musicKit<number>('music.volume');

  expect(await volume()).toBeCloseTo(0.8);
  await slider().focus();
  await app.page.keyboard.press('Home');
  await expect.poll(volume).toBe(0);
  await app.page.keyboard.press('ArrowRight');
  await expect.poll(volume).toBeGreaterThan(0);
  await app.page.keyboard.press('End');
  await expect.poll(volume).toBe(1);

  await app.button('Mute').click();
  await expect.poll(volume).toBe(0);
  await app.restart();
  await expect(app.button('Unmute')).toBeVisible();
  await app.button('Unmute').click();
  await expect.poll(volume).toBe(1);
});

test('follows the keyboard, except while typing', async ({ launch }) => {
  const app = await launch();
  const { page, display } = app;
  await app.openAlbum('Tidewater');
  await app.row('Tidewater', 'Paper Lanterns').dblclick();
  await expect(app.button('Pause')).toBeVisible();

  await page.keyboard.press('Space');
  await expect(app.button('Pause')).toBeHidden();
  await page.keyboard.press('Space');
  await expect(app.button('Pause')).toBeVisible();
  await page.keyboard.press('Control+ArrowRight');
  await expect(display).toContainText('Slow Harbour');
  await page.keyboard.press('Control+ArrowLeft');
  await expect(display).toContainText('Paper Lanterns');

  await page.keyboard.press('Control+f');
  const search = page.getByRole('searchbox', { name: 'Search' });
  await expect(search).toBeFocused();
  await page.keyboard.type('low tide');
  await expect(search).toHaveValue('low tide');
  await expect(app.button('Pause')).toBeVisible();
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.getByRole('heading', { name: 'Tidewater', level: 1 })).toBeVisible();
  await page.keyboard.press('Control+,');
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('shortcuts also work with Caps Lock on, and searching leaves the full-screen player', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page } = app;
  const search = page.getByRole('searchbox', { name: 'Search' });
  await app.open('Songs');
  await app.row('Songs', 'Hedgerow').click();
  await page.keyboard.press('Control+A');
  await expect(app.table('Songs').locator('[data-row][aria-selected="false"]')).toHaveCount(0);
  await page.keyboard.press('Control+F');
  await expect(search).toBeFocused();

  await app.open('Browse');
  await app.row('Top Songs', 'Violet Hour').dblclick();
  await app.button('Open the full-screen player').click();
  await expect(page.getByRole('region', { name: 'Full-screen player' })).toBeVisible();
  await page.keyboard.press('Control+f');
  await expect(page.getByRole('region', { name: 'Full-screen player' })).toBeHidden();
  await expect(search).toBeFocused();
});

test('goes through menus with the keyboard, into a submenu and back to where it was', async ({ launch }) => {
  const app = await launch();
  const { page } = app;
  const item = (name: string) => page.getByRole('menuitem', { name });
  await app.open('Browse');
  await app.row('Top Songs', 'Violet Hour').click({ button: 'right' });
  await expect(item('Add to Playlist')).toBeVisible();
  await page.mouse.move(5, 5);
  await page.keyboard.press('Home');
  for (const name of ['Play', 'Play Next', 'Play Last', 'Create Station', 'Add to Playlist']) {
    await expect(page.getByRole('menuitem', { name, exact: true })).toBeFocused();
    if (name !== 'Add to Playlist') await page.keyboard.press('ArrowDown');
  }
  await page.keyboard.press('ArrowRight');
  await expect(item('New Playlist…')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(item('New Playlist…')).toBeHidden();
  await expect(item('Add to Playlist')).toBeFocused();
});

test('leads from the playing song to its album, its artist and its menu', async ({ launch }) => {
  const app = await launch();
  const { page, display } = app;
  const heading = (name: string) => page.getByRole('heading', { name, level: 1 });
  await app.open('Browse');
  await app.row('Top Songs', 'Violet Hour').dblclick();
  await display.getByRole('button', { name: 'Violet Hour' }).click();
  await expect(heading('Neon Cartography')).toBeVisible();
  await display.getByRole('button', { name: /Juniper Static/ }).click();
  await expect(heading('Juniper Static')).toBeVisible();

  await app.button('More about this song').click();
  await page.getByRole('menuitem', { name: 'Go to Album' }).click();
  await expect(heading('Neon Cartography')).toBeVisible();
  await app.choose(display.getByRole('button', { name: 'Violet Hour' }), 'Go to Artist');
  await expect(heading('Juniper Static')).toBeVisible();
  expect(app.errors).toEqual([]);
});
