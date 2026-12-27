import { columnOf, expect, test } from './support/app';

test('creates, fills, renames, changes and deletes a playlist on this PC', async ({ launch }) => {
  const app = await launch();
  const { page, sidebar } = app;
  const dialog = page.getByRole('dialog');
  await app.button('New playlist').click();
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await expect(dialog.getByRole('radio', { name: /In your Apple Music library/ })).toBeDisabled();
  await page.keyboard.type('Rainy Drive');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Rainy Drive', level: 1 })).toBeVisible();
  await expect(page.getByText('No songs yet')).toBeVisible();

  await app.open('Listen Now');
  await app.openAlbum('Tidewater');
  await app.row('Tidewater', 'Paper Lanterns').click();
  await app.row('Tidewater', 'Saltlight').click({ modifiers: ['Shift'] });
  await app.choose(app.row('Tidewater', 'Slow Harbour'), 'Add to Playlist', 'Rainy Drive');
  await expect(page.getByText('4 songs added to “Rainy Drive”')).toBeVisible();
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  const songs = app.table('Rainy Drive');
  await expect.poll(() => columnOf(songs, 'Title')).toEqual(['Paper Lanterns', 'Slow Harbour', 'Every Other Window', 'Saltlight']);

  await app.choose(app.row('Rainy Drive', 'Slow Harbour'), 'Remove from Playlist');
  await app.row('Rainy Drive', 'Saltlight').click();
  await page.keyboard.press('Delete');
  await expect.poll(() => columnOf(songs, 'Title')).toEqual(['Paper Lanterns', 'Every Other Window']);

  await app.choose(sidebar.getByRole('button', { name: /Rainy Drive/ }), 'Rename…');
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
  await page.keyboard.type('Night Drive');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Night Drive', level: 1 })).toBeVisible();

  await app.restart();
  await app.sidebar.getByRole('button', { name: /Night Drive/ }).click();
  await expect.poll(() => columnOf(app.table('Night Drive'), 'Title')).toEqual(['Paper Lanterns', 'Every Other Window']);
  await app.choose(app.sidebar.getByRole('button', { name: /Night Drive/ }), 'Delete…');
  await app.page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(app.sidebar.getByText('No playlists yet')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('makes playlists in the Apple Music library, and copies those Apple does not let it change', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  const { page, apple } = app;
  await app.openLibraryAlbum('Field Notes');
  await app.choose(app.row('Field Notes', 'Bramble Tea'), 'Add to Playlist', 'New Playlist…');
  await page.getByRole('dialog').getByRole('textbox', { name: 'Name' }).fill('Tea Time');
  await page.getByText('In your Apple Music library').click();
  await app.button('Create').click();
  await expect(page.getByRole('heading', { name: 'Tea Time', level: 1 })).toBeVisible();
  expect(apple.calls('POST', '/v1/me/library/playlists')[0]!.body).toEqual({
    attributes: { name: 'Tea Time' },
    relationships: { tracks: { data: [{ id: 'i.1001002', type: 'library-songs' }] } },
  });
  await expect(app.sidebar.getByRole('button', { name: 'Tea Time' })).toBeVisible();

  await app.openLibraryAlbum('Field Notes');
  await app.choose(app.row('Field Notes', 'Hedgerow'), 'Add to Playlist', 'Tea Time');
  await expect(page.getByText('1 song added to “Tea Time”')).toBeVisible();
  await app.sidebar.getByRole('button', { name: 'Tea Time' }).click();
  await expect.poll(() => columnOf(app.table('Tea Time'), 'Title')).toEqual(['Bramble Tea', 'Hedgerow']);

  await app.choose(app.row('Tea Time', 'Hedgerow'), 'Remove from Playlist');
  await expect(page.getByRole('dialog', { name: 'This has to be done in Apple Music' })).toBeVisible();
  await app.button('Make a Copy').click();
  await expect(page.getByText('Kept on this PC').first()).toBeVisible();
  await app.choose(app.row('Tea Time', 'Hedgerow'), 'Remove from Playlist');
  await expect.poll(() => columnOf(app.table('Tea Time'), 'Title')).toEqual(['Bramble Tea']);
  expect(apple.world.playlistSongs.get('p.new2')).toHaveLength(2);
});

test('adds music from the catalogue to the library', async ({ launch }) => {
  const app = await launch({ isSignedIn: true });
  await app.open('Browse');
  await app.choose(app.row('Top Songs', 'Halogen'), 'Add to Library');
  await expect(app.page.getByText('Added to your library.', { exact: false })).toBeVisible();
  const [request] = app.apple.calls('POST', '/v1/me/library');
  expect(request!.path).toBe('/v1/me/library?ids[songs]=1000506');
  expect(request!.userToken).toBe('test-user-token');
});
