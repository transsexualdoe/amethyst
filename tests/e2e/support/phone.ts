import { join } from 'node:path';
import { mp3, PIXEL, put } from '../../support/audio-files';
import { expect, type RunningApp } from './app';

/** Fully tagged silent files keep the test independent of online searches. */
export async function addPhoneMusic(app: RunningApp): Promise<void> {
  const folder = join(app.profile, 'Music');
  const album = {
    album: 'Night Maps',
    albumArtist: 'Juniper Static',
    artist: 'Juniper Static',
    genre: 'Electronic',
    year: '2026',
    picture: PIXEL,
  };
  await put(join(folder, '1.mp3'), mp3({ ...album, title: 'First Light', track: '1' }, 30));
  await put(join(folder, '2.mp3'), mp3({ ...album, title: 'Second Wind', track: '2' }, 2));
  await put(join(folder, '3.mp3'), mp3({ ...album, title: 'Third Rail', track: '3' }, 30));
  await app.electron.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as never;
  }, folder);
  await app.button('Choose another folder…').click();
  await expect(app.row('Songs', 'First Light')).toBeVisible();
}

export async function phoneDetails(app: RunningApp): Promise<{ address: string; code: string }> {
  const section = app.page.getByRole('region', { name: 'Phone access' });
  const address = section.getByLabel('Phone address');
  const code = section.getByLabel('Pairing code');
  await expect(address).toHaveText(/^http:\/\/127\.0\.0\.1:\d+$/);
  await expect(code).toHaveText(/^[A-Z2-9]{8}$/);
  return { address: await address.innerText(), code: await code.innerText() };
}

export async function enablePhone(app: RunningApp): Promise<{ address: string; code: string }> {
  await app.button('Settings').click();
  await app.page.getByRole('switch', { name: 'Phone access' }).click();
  return phoneDetails(app);
}
