import { join } from 'node:path';
import { put } from '../support/audio-files';
import { expect, type RunningApp, test } from './support/app';

/** Beside every dialog, near the left edge of the window. */
const OUTSIDE = { x: 5, y: 300 } as const;

/** Whether nothing covers the middle of the message, as the eye and the mouse would find it. */
const isOnTop = (app: RunningApp, text: string) =>
  app.page.evaluate(`(() => {
    const element = [...document.querySelectorAll('p')].find(({ textContent }) => textContent === ${JSON.stringify(text)});
    if (!element) return false;
    const { x, y, width, height } = element.getBoundingClientRect();
    return document.elementFromPoint(x + width / 2, y + height / 2) === element;
  })()`);

test('shows messages above an open dialog, where they can be read and dismissed', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const message = 'That file is not a library exported from iTunes.';
  const path = await put(join(app.profile, 'Library.xml'), 'something else');
  await app.electron.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [file] })) as never;
  }, path);
  await app.button('Settings').click();
  await app.button('Choose a File…').click();
  await expect.poll(() => isOnTop(app, message)).toBe(true);
  await app.button('Dismiss').click();
  await expect(page.getByText(message)).toBeHidden();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();

  // One that is still there when the dialog closes stays to be read.
  await app.button('Choose a File…').click();
  await expect(page.getByText(message)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => isOnTop(app, message)).toBe(true);
  expect(app.errors).toEqual([]);
});

test('keeps what was typed when a click beside the dialog closes it', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  await app.button('Settings').click();
  await app.button('Change…').click();
  await app.button('Change Anyway').click();
  await page.getByLabel('Application ID').fill('1234567890123456789');
  await page.mouse.click(OUTSIDE.x, OUTSIDE.y);
  await expect(page.getByRole('dialog')).toBeHidden();
  await app.button('Settings').click();
  await expect(page.getByText('1234567890123456789')).toBeVisible();
});

test('does not offer to sign in while Apple Music is out of reach', async ({ launch }) => {
  const app = await launch();
  await app.stop();
  app.apple.isOffline = true;
  await app.start();
  await app.open('Listen Now');
  await expect(app.page.getByRole('heading', { name: 'Apple Music is out of reach' })).toBeVisible();
  await expect(app.button('Sign In Playing previews only')).toBeDisabled();
  app.apple.isOffline = false;
  await app.button('Try Again').click();
  await expect(app.button('Sign In Playing previews only')).toBeEnabled();
});
