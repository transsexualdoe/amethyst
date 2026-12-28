import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import createQr from 'qrcode-generator';
import { expect, test } from './support/app';
import { addPhoneMusic, enablePhone, phoneDetails } from './support/phone';

async function pair({ address, code }: { address: string; code: string }) {
  const response = await fetch(address + '/pair', {
    method: 'POST',
    headers: { Origin: address, 'Content-Type': 'application/json', 'User-Agent': 'iPhone' },
    body: JSON.stringify({ code }),
  });
  expect(response.status).toBe(204);
  return { cookie: response.headers.get('set-cookie')!.split(';')[0]! };
}

test('only paired phones can read the library, including after a restart', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await app.button('Settings').click();
  const section = () => app.page.getByRole('region', { name: 'Phone access' });
  const toggle = () => section().getByRole('switch', { name: 'Phone access' });
  await expect(toggle()).not.toBeChecked();
  await expect(section().getByLabel('Phone address')).toHaveCount(0);
  await toggle().click();
  const first = await phoneDetails(app);
  const qr = section().getByRole('img', { name: 'Scan to pair your phone' });
  await expect(qr).toBeVisible();
  const firstImage = await qr.getAttribute('src');
  const expected = createQr(0, 'M');
  expected.addData(first.address + '/#' + first.code);
  expected.make();
  expect(firstImage).toBe(expected.createDataURL(4));
  await section().getByRole('button', { name: 'New Code' }).click();
  await expect(qr).not.toHaveAttribute('src', firstImage!);
  const next = await phoneDetails(app);
  expect(next.code).not.toEqual(first.code);
  expect((await fetch(next.address + '/library')).status).toBe(401);
  const headers = await pair(next);
  await expect(section().getByText('iPhone')).toBeVisible();
  await expect(section().getByLabel('Pairing code')).not.toHaveText(next.code);
  await section().screenshot({ path: test.info().outputPath('settings.png') });

  await app.restart();
  await app.button('Settings').click();
  await expect(toggle()).toBeChecked();
  await expect(section().getByText('iPhone')).toBeVisible();
  const { address } = await phoneDetails(app);
  expect((await fetch(address + '/library', { headers })).status).toBe(200);
  await section().getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(section().getByText('iPhone')).toBeHidden();
  expect((await fetch(address + '/library', { headers })).status).toBe(401);
  await toggle().click();
  await expect(toggle()).not.toBeChecked();
  await expect.poll(() => fetch(address).then(() => true, () => false)).toBe(false);
  expect(app.errors).toEqual([]);
});

test('closing the window quits by default', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await expect(app.button('Settings')).toBeVisible();
  const closed = app.electron.waitForEvent('close');
  await app.page.close();
  await closed;
});

test('closing into the tray keeps streaming and a second launch reopens the player', async ({ launch, discord }) => {
  const app = await launch({ isSetUp: false });
  await addPhoneMusic(app);
  const details = await enablePhone(app);
  const headers = await pair(details);
  await app.page.keyboard.press('Escape');
  await app.row('Songs', 'First Light').dblclick();
  await expect.poll(() => discord.current?.details).toBe('First Light');
  await app.page.close();
  await expect.poll(() => discord.current).toBeNull();
  await expect.poll(async () => JSON.parse(await readFile(join(app.profile, 'current-lyrics.json'), 'utf8'))).toBeNull();
  const library = await fetch(details.address + '/library', { headers });
  expect(await library.json()).toMatchObject({ tracks: expect.arrayContaining([expect.objectContaining({ title: 'First Light' })]) });
  const opened = app.electron.waitForEvent('window');
  await app.electron.evaluate(({ app }) => { app.emit('second-instance', {}, [], '', {}); });
  const page = await opened;
  await page.getByRole('grid', { name: 'Songs' }).locator('[data-row]').filter({ hasText: 'Third Rail' }).dblclick();
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await expect.poll(() => discord.current?.details).toBe('Third Rail');
  await page.close();
  await app.stop();
  await expect(fetch(details.address)).rejects.toThrow();
});

test('the tray menu reopens the web player and Quit stops the server', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  await addPhoneMusic(app);
  await app.openWebPlayer();
  // Windows owns the menu, so capture the menu passed to the real tray.
  const choose = await app.electron.evaluateHandle(({ Tray }) => {
    let menu: Electron.Menu | null = null;
    const original = Tray.prototype.setContextMenu;
    Tray.prototype.setContextMenu = function (next) {
      menu = next;
      original.call(this, next);
    };
    return (label: string) => {
      const item = menu?.items.find(entry => entry.label === label);
      if (!item) throw new Error('Missing tray item ' + label);
      item.click();
    };
  });
  const { address } = await enablePhone(app);
  await app.page.close();
  const opened = app.electron.waitForEvent('window');
  await choose.evaluate(run => run('Open Amethyst'));
  const page = await opened;
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Apple Music', exact: true }).click();
  await expect.poll(() => app.inWebPlayer('document.querySelector("h1")?.textContent').catch(() => null))
    .toBe('Stand-in for Apple Music');
  await page.close();
  const closed = app.electron.waitForEvent('close');
  await choose.evaluate(run => run('Quit'));
  await closed;
  await expect(fetch(address)).rejects.toThrow();
});
