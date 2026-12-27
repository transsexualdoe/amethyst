import { FakeIntiface } from '../support/fake-intiface';
import { expect, type RunningApp, test as base } from './support/app';

const test = base.extend<{ intiface: FakeIntiface }>({
  intiface: async ({}, use) => {
    const intiface = await FakeIntiface.start();
    await use(intiface);
    await intiface.stop();
  },
});

/** Right after a dialog opens over Apple's page, Chromium still sends an instant click to the page below. */
const AS_FAST_AS_A_PERSON = 250;

const open = async (app: RunningApp) => {
  await app.button('Open Apple Music').click();
  await app.openWebPlayer();
};
const clockOf = (app: RunningApp) =>
  app.display.getByRole('slider', { name: 'Position in the song' }).getAttribute('aria-valuenow').then(Number);

test('plays Apple’s web player without a developer token, and controls it from the bar', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  await expect(page.getByRole('heading', { name: 'Where is your music?' })).toBeVisible();
  await open(app);
  await app.pressInWebPlayer('one');
  await expect(app.display).toContainText('One');
  await expect(app.display).toContainText('Page Artist — Page Album');
  await expect(app.button('Pause')).toBeVisible();
  await expect.poll(() => clockOf(app)).toBeGreaterThan(0.5);

  await app.button('Next').click();
  await expect(app.display).toContainText('Two');
  await app.button('Pause').click();
  await expect.poll(() => app.inWebPlayer('document.getElementById("sound").paused')).toBe(true);
  await app.button('Play').click();
  await expect.poll(() => app.inWebPlayer('document.getElementById("sound").paused')).toBe(false);

  // The volume works in both directions.
  await page.getByRole('banner').getByRole('slider', { name: 'Volume' }).focus();
  await page.keyboard.press('Home');
  await expect.poll(() => app.inWebPlayer('document.getElementById("sound").volume')).toBe(0);
  await page.keyboard.press('End');
  await expect.poll(() => app.inWebPlayer('document.getElementById("sound").volume')).toBe(1);
  await page.waitForTimeout(1_000);
  await app.pressInWebPlayer('mute');
  await expect(app.button('Unmute')).toBeVisible();
  await app.button('Unmute').click();
  await expect.poll(() => app.inWebPlayer('document.getElementById("sound").volume')).toBe(1);

  // Music goes on behind other pages.
  await app.open('Songs');
  await expect(page.getByRole('region', { name: 'Apple Music web player' })).toBeHidden();
  const before = await clockOf(app);
  await expect.poll(() => clockOf(app)).toBeGreaterThan(before + 0.5);
  await app.button('Up Next').click();
  await app.button('Show Web Player').click();
  await expect(page.getByRole('region', { name: 'Apple Music web player' })).toBeVisible();
  await expect(app.display).toContainText('Two');

  await app.restart();
  await app.openWebPlayer();
  await expect(app.page.getByRole('region', { name: 'Apple Music web player' })).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('gives Apple’s page nothing of the app, and keeps it on Apple’s sites', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { electron } = app;
  await electron.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    shell.openExternal = async (url) => void opened.push(url);
  });
  const opened = () => electron.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
  const address = () => app.inWebPlayer<string>('location.href');
  await open(app);
  expect(await app.inWebPlayer('document.getElementById("bridge").textContent')).toBe('undefined undefined undefined');
  const answer = (name: string) => app.inWebPlayer(`navigator.permissions.query({ name: '${name}' }).then(({ state }) => state)`);
  expect(await answer('geolocation')).toBe('denied');
  expect(await answer('microphone')).toBe('denied');

  await app.inWebPlayer('void document.querySelector("a").click()');
  await expect.poll(opened).toEqual(['https://example.com/outside']);
  expect(await address()).toBe('https://music.apple.com/');
  await app.inWebPlayer(`void window.open('file:///C:/Windows')`);
  await app.inWebPlayer(`void (location.href = 'music://open')`);
  await app.page.waitForTimeout(300);
  expect(await opened()).toHaveLength(1);
  expect(await address()).toBe('https://music.apple.com/');

  await app.pressInWebPlayer('popup');
  const popup = () =>
    electron.evaluate(async ({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find((it) => it.webContents.getURL().includes('idmsa'));
      return window?.webContents.executeJavaScript('[document.body.innerText, typeof window.amethyst]');
    });
  await expect.poll(popup).toEqual(['Apple sign-in', 'undefined']);

  // Only this one view may be made, with whatever settings the page asks for.
  const attached = await app.page.evaluate(`new Promise((resolve) => {
    const view = document.createElement('webview');
    view.src = 'https://example.com/';
    view.addEventListener('dom-ready', () => resolve('attached'));
    setTimeout(resolve, 1500, 'refused');
    document.body.append(view);
  })`);
  expect(attached).toBe('refused');
});

test('goes away when it is turned off, and comes back', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page } = app;
  const isPageOpen = () =>
    app.electron.evaluate(({ webContents }) => webContents.getAllWebContents().some((contents) => contents.getType() === 'webview'));
  const webPlayer = app.page.getByRole('switch', { name: 'Web player' });
  await open(app);
  await app.pressInWebPlayer('one');
  await expect(app.button('Pause')).toBeVisible();
  await app.button('Settings').click();
  await expect(webPlayer).toBeChecked();
  await page.waitForTimeout(AS_FAST_AS_A_PERSON);
  await webPlayer.click();
  await expect(webPlayer).not.toBeChecked();
  await expect.poll(isPageOpen).toBe(false);
  await expect(app.display).toContainText('Nothing is playing');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'The web player is off' })).toBeVisible();
  await expect(app.sidebar.getByRole('button', { name: 'Web Player' })).toHaveCount(0);

  await app.restart();
  await expect(app.page.getByText('Apple’s web player is off')).toBeVisible();
  await expect(app.button('Open Apple Music')).toHaveCount(0);
  await app.open('Songs');
  await expect(app.button('Add a Folder…')).toBeVisible();
  await expect(app.button('Open Web Player')).toHaveCount(0);
  await app.button('Back').click();
  expect(await isPageOpen()).toBe(false);
  await app.button('Settings').click();
  await app.page.getByRole('switch', { name: 'Web player' }).click();
  await app.page.keyboard.press('Escape');
  await open(app);
  await app.pressInWebPlayer('one');
  await expect(app.button('Pause')).toBeVisible();
  expect(app.errors).toEqual([]);
});

test('says so when Apple’s page cannot be reached or stops working, and tries again', async ({ launch }) => {
  const app = await launch({ isSetUp: false });
  const { page, electron } = app;
  const setOffline = (isOffline: boolean) =>
    electron.evaluate((_electron, value) => void Object.assign(globalThis, { webPlayerIsOffline: value }), isOffline);
  await setOffline(true);
  await app.button('Open Apple Music').click();
  await expect(page.getByRole('heading', { name: 'Apple Music is out of reach' })).toBeVisible();
  await setOffline(false);
  await app.button('Try Again').click();
  await app.openWebPlayer();
  await app.pressInWebPlayer('one');
  await expect(app.button('Pause')).toBeVisible();

  await electron.evaluate(({ webContents }) =>
    webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')!.forcefullyCrashRenderer(),
  );
  await expect(page.getByRole('heading', { name: 'Apple’s page stopped working' })).toBeVisible();
  await expect(app.display).toContainText('Nothing is playing');
  await app.button('Try Again').click();
  await app.openWebPlayer();
  await expect(page.getByRole('heading', { name: 'Apple’s page stopped working' })).toBeHidden();
});

test('shows the song on Discord', async ({ launch, discord }) => {
  const app = await launch({ isSetUp: false });
  await app.button('Settings').click();
  await app.page.getByLabel('Application ID').fill('1234567890123456789');
  await app.page.keyboard.press('Enter');
  await app.page.keyboard.press('Escape');
  await open(app);
  await app.pressInWebPlayer('one');
  await expect.poll(() => discord.current?.details).toBe('One');
  const shown = JSON.stringify(discord.current);
  expect(shown).toContain('Page Artist');
  expect(shown).toContain('https://is1-ssl.mzstatic.com/image/One/512x512bb.jpg');
  expect(shown).toContain('https://music.apple.com/us/album/page/1?i=0');
});

const STOPS: Record<string, (app: RunningApp) => Promise<unknown>> = {
  'pausing on Apple’s page': (app) => app.pressInWebPlayer('pause'),
  'muting on Apple’s page': async (app) => {
    await app.page.waitForTimeout(900);
    await app.pressInWebPlayer('mute');
  },
  'pausing in the bar': (app) => app.button('Pause').click(),
  'muting in the bar': (app) => app.button('Mute').click(),
  'the stop button beside Apple’s page': (app) => app.button('Stop Devices').click(),
  'the stop shortcut inside Apple’s page': (app) =>
    app.electron.evaluate(({ webContents }) => {
      const view = webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')!;
      view.sendInputEvent({ type: 'keyDown', keyCode: 'F12', modifiers: ['control', 'shift'] });
    }),
  'a crash of Apple’s page': (app) =>
    app.electron.evaluate(({ webContents }) =>
      webContents.getAllWebContents().find((contents) => contents.getType() === 'webview')!.forcefullyCrashRenderer(),
    ),
  'turning the web player off': async (app) => {
    await app.button('Settings').click();
    await app.page.waitForTimeout(AS_FAST_AS_A_PERSON);
    await app.page.getByRole('switch', { name: 'Web player' }).click();
  },
  'Apple’s page hanging': (app) => app.pressInWebPlayer('hang'),
  'leaving the player for another page of Apple’s': (app) =>
    app.inWebPlayer(`void document.querySelectorAll('a')[1].click()`),
};

for (const [name, stop] of Object.entries(STOPS)) {
  test(`stops the devices: ${name}`, async ({ launch, intiface }) => {
    const app = await launch({ isSetUp: false });
    const { page } = app;
    await app.button('Settings').click();
    const dialog = page.getByRole('dialog', { name: 'Settings' });
    await dialog.getByLabel('Intiface address').fill(intiface.url);
    await page.keyboard.press('Enter');
    await dialog.getByRole('switch', { name: 'Haptic devices' }).click();
    await expect(dialog.getByText('Connected to Intiface')).toBeVisible();
    await page.keyboard.press('Escape');
    await app.button('Haptics').click();
    const panel = page.getByRole('complementary', { name: 'Haptics' });
    await panel.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Pattern' }).click();
    await panel.getByRole('group', { name: 'Pattern' }).getByRole('button', { name: 'Steady' }).click();
    await open(app);
    await app.pressInWebPlayer('one');
    await expect.poll(() => intiface.isMoving).toBe(true);
    await stop(app);
    await expect.poll(() => intiface.isMoving, { intervals: [20], timeout: 2_500 }).toBe(false);
    await page.waitForTimeout(600);
    expect(intiface.isMoving).toBe(false);
  });
}
