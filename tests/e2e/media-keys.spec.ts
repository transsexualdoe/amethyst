import { expect, test } from './support/app';

test('tells Windows what is playing, and follows its media controls', async ({ launch }) => {
  const app = await launch();
  const { page } = app;
  // Tests cannot press keys in Windows itself, so they call what Windows would call.
  await page.addInitScript(`{
    const register = MediaSession.prototype.setActionHandler;
    window.mediaHandlers = {};
    MediaSession.prototype.setActionHandler = function (action, handler) {
      window.mediaHandlers[action] = handler;
      return register.call(this, action, handler ?? null);
    };
  }`);
  await page.reload();
  const press = (action: string) => page.evaluate(`window.mediaHandlers.${action}({ action: '${action}' })`);

  await app.openAlbum('Neon Cartography');
  await app.row('Neon Cartography', 'Gridlines').dblclick();
  await expect(app.button('Pause')).toBeVisible();
  await expect.poll(() => page.evaluate('navigator.mediaSession.metadata?.title')).toBe('Gridlines');
  await press('nexttrack');
  await expect(app.display).toContainText('Violet Hour');
  await expect(app.button('Pause')).toBeVisible();
  await press('pause');
  // The album page has a Play button as well.
  await expect(page.getByRole('banner').getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await press('play');
  await expect(app.button('Pause')).toBeVisible();
  await press('previoustrack');
  await expect(app.display).toContainText('Gridlines');
  expect(app.errors).toEqual([]);
});
