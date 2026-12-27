import { FakeIntiface } from '../support/fake-intiface';
import { expect, type RunningApp, test as base } from './support/app';

const test = base.extend<{ intiface: FakeIntiface }>({
  intiface: async ({}, use) => {
    const intiface = await FakeIntiface.start();
    await use(intiface);
    await intiface.stop();
  },
});

const panelOf = (app: RunningApp) => app.page.getByRole('complementary', { name: 'Haptics' });

/** Switches the feature on. The address comes first, so that a real Intiface on this computer is never reached. */
async function turnOn(app: RunningApp, intiface: FakeIntiface, mode = 'Pattern'): Promise<void> {
  await app.button('Settings').click();
  const dialog = app.page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByLabel('Intiface address').fill(intiface.url);
  await app.page.keyboard.press('Enter');
  await dialog.getByRole('switch', { name: 'Haptic devices' }).click();
  await expect(dialog.getByText('Connected to Intiface')).toBeVisible();
  await app.page.keyboard.press('Escape');
  await app.button('Haptics').click();
  await panelOf(app).getByRole('group', { name: 'Mode' }).getByRole('button', { name: mode }).click();
  await panelOf(app).getByRole('group', { name: 'Pattern' }).getByRole('button', { name: 'Steady' }).click();
}

async function play(app: RunningApp): Promise<void> {
  await app.openAlbum('Neon Cartography');
  await app.row('Neon Cartography', 'Gridlines').dblclick();
  await expect(app.button('Pause')).toBeVisible();
}

test('is off at first, then connects, lists devices and keeps to the limit', async ({ launch, intiface }) => {
  const app = await launch();
  const { page } = app;
  await expect(app.button('Haptics')).toBeHidden();
  await expect(app.button('Stop Devices')).toBeHidden();
  await turnOn(app, intiface);
  await play(app);
  // Half of full speed is the limit at first, and patterns start at 70 % of it.
  await expect.poll(() => intiface.values.at(-1)).toBe(7);

  await app.button('Settings').click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await expect(dialog.getByRole('list', { name: 'Devices' })).toHaveText('Test Vibrator');
  await dialog.getByRole('slider', { name: 'Maximum intensity' }).focus();
  await page.keyboard.press('End');
  await expect.poll(() => intiface.values.at(-1)).toBe(14);
  await page.keyboard.press('Home');
  await expect.poll(() => intiface.isMoving).toBe(false);

  await dialog.getByRole('switch', { name: 'Haptic devices' }).click();
  await expect.poll(() => intiface.connections).toBe(0);
  await expect(app.button('Haptics')).toBeHidden();
  expect(app.errors).toEqual([]);
});

const STOPS: Record<string, (app: RunningApp, intiface: FakeIntiface) => Promise<unknown>> = {
  'pausing': (app) => app.button('Pause').click(),
  'muting': (app) => app.button('Mute').click(),
  'turning the volume down to nothing': async ({ page }) => {
    await page.getByRole('banner').getByRole('slider', { name: 'Volume' }).focus();
    await page.keyboard.press('Home');
  },
  'the stop button': (app) => app.button('Stop Devices').click(),
  'the stop button in an open dialog': async (app) => {
    await app.button('Settings').click();
    await app.page.getByRole('dialog').getByRole('button', { name: 'Stop Devices' }).click();
  },
  'the stop button in the full-screen player': async (app) => {
    await app.button('Open the full-screen player').click();
    await app.page.getByRole('region', { name: 'Full-screen player' }).getByRole('button', { name: 'Stop Devices' }).click();
  },
  'the stop button while a menu is open': async (app) => {
    await app.button('More about this song').click();
    await expect(app.page.getByRole('menu')).toBeVisible();
    await app.button('Stop Devices').click();
  },
  'the keyboard shortcut': (app) => app.page.keyboard.press('Control+Shift+F12'),
  'a crash of the page': (app) =>
    app.electron.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.webContents.forcefullyCrashRenderer()),
  'a page that hangs': (app) => app.page.evaluate('void setTimeout(() => { const end = Date.now() + 3000; while (Date.now() < end); })'),
  'reloading the page': (app) => app.page.reload(),
  'a lost connection': async (_app, intiface) => intiface.hangUp(),
  'quitting': (app) => app.stop(),
};

for (const [name, stop] of Object.entries(STOPS)) {
  test(`stops the devices: ${name}`, async ({ launch, intiface }) => {
    const app = await launch();
    await turnOn(app, intiface);
    await play(app);
    await expect.poll(() => intiface.isMoving).toBe(true);
    const before = intiface.received.length;
    await stop(app, intiface);
    await expect.poll(() => intiface.isMoving, { intervals: [20], timeout: 2_000 }).toBe(false);
    // Not just a pause in the pattern: the devices were told to stop, or lost their app.
    expect(intiface.received.slice(before).some(({ type }) => type !== 'output')).toBe(true);
    const settled = intiface.received.length;
    await new Promise((resolve) => setTimeout(resolve, 700));
    expect(intiface.received.slice(settled).filter(({ type }) => type === 'output')).toEqual([]);
    if (name === 'quitting') expect(intiface.received.slice(-2)).toEqual([{ type: 'stop' }, { type: 'gone' }]);
  });
}

test('goes on after a pause by itself, but after a stop or a lost connection only when told to', async ({ launch, intiface }) => {
  const app = await launch();
  await turnOn(app, intiface);
  await play(app);
  await expect.poll(() => intiface.isMoving).toBe(true);
  await app.button('Pause').click();
  await expect.poll(() => intiface.isMoving).toBe(false);
  await app.page.getByRole('banner').getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => intiface.isMoving).toBe(true);

  // Pressing it twice in a hurry must not start the devices again.
  await app.button('Stop Devices').dblclick();
  await expect.poll(() => intiface.isMoving).toBe(false);
  await app.page.waitForTimeout(300);
  expect(intiface.isMoving).toBe(false);
  await app.button('Resume').click();
  await expect.poll(() => intiface.isMoving).toBe(true);

  intiface.hangUp();
  await expect(app.page.getByText(/connection to Intiface was lost/).first()).toBeVisible();
  await expect(panelOf(app).getByText('Connected to Intiface')).toBeVisible({ timeout: 6_000 });
  await app.page.waitForTimeout(300);
  expect(intiface.isMoving).toBe(false);
  await app.button('Resume').first().click();
  await expect.poll(() => intiface.isMoving).toBe(true);
});

test('taps a tempo, keeps it for the song and clears it', async ({ launch, intiface }) => {
  const app = await launch();
  await turnOn(app, intiface, 'Tap Tempo');
  await panelOf(app).getByRole('group', { name: 'Pattern' }).getByRole('button', { name: 'Pulse' }).click();
  await play(app);
  await expect(panelOf(app).getByText('This song has no tempo yet')).toBeVisible();
  expect(intiface.values).toEqual([]);

  const pad = panelOf(app).getByRole('button', { name: 'Tap the beat' });
  for (let tap = 0; tap < 6; tap += 1) {
    await pad.dispatchEvent('pointerdown', { button: 0 });
    await app.page.waitForTimeout(500);
  }
  const tempo = () => panelOf(app).getByText(/^\d+(\.\d)? BPM$/);
  const bpm = Number.parseFloat(await tempo().innerText());
  // About 120, but a busy computer taps less evenly.
  expect(bpm).toBeGreaterThan(90);
  expect(bpm).toBeLessThan(140);
  // Pulses, so the devices start and stop with the beat.
  await expect.poll(() => intiface.values.filter((value) => value === 0).length).toBeGreaterThan(2);

  await app.restart();
  await play(app);
  await app.button('Haptics').click();
  await expect(tempo()).toHaveText(`${bpm} BPM`);
  // Looking once a second could fall between the pulses every time.
  await expect.poll(() => intiface.isMoving, { intervals: [20] }).toBe(true);
  await app.button('Next').click();
  await expect(panelOf(app).getByText('This song has no tempo yet')).toBeVisible();
  await app.button('Previous').click();
  await panelOf(app).getByRole('button', { name: 'Clear' }).click();
  await expect(tempo()).toBeHidden();
  await expect.poll(() => intiface.isMoving).toBe(false);
});

/** Captures an invented tone, so that the test does not depend on what this computer plays. */
async function pretendToHear({ page }: RunningApp, volume: number): Promise<void> {
  await page.evaluate(`navigator.mediaDevices.getDisplayMedia = async () => {
    const context = new AudioContext();
    const output = context.createMediaStreamDestination();
    const tone = new OscillatorNode(context, { frequency: 80 });
    tone.connect(new GainNode(context, { gain: ${volume} })).connect(output);
    tone.start();
    return output.stream;
  }`);
}

test('follows the sound', async ({ launch, intiface }) => {
  const app = await launch();
  await pretendToHear(app, 0.2);
  await turnOn(app, intiface, 'Sound');
  await play(app);
  await expect(panelOf(app).getByText('Following the sound')).toBeVisible();
  // A steady tone counts as full strength, and the limit is half.
  await expect.poll(() => intiface.values.at(-1)).toBe(10);
  await app.button('Pause').click();
  await expect.poll(() => intiface.isMoving).toBe(false);
});

test('says so when nothing can be heard, and falls back to a pattern', async ({ launch, intiface }) => {
  const app = await launch();
  await pretendToHear(app, 0);
  await turnOn(app, intiface, 'Sound');
  await play(app);
  await expect(app.page.getByText(/Amethyst cannot hear this song/).first()).toBeVisible();
  await expect(panelOf(app).getByText('Following a pattern')).toBeVisible();
  await expect.poll(() => intiface.values.at(-1)).toBe(7);
});

test('may capture sound only while it is on and follows the sound', async ({ launch, intiface }) => {
  const app = await launch();
  const capture = () =>
    app.page.evaluate<string>(`navigator.mediaDevices.getDisplayMedia({ video: true, audio: true }).then(
      (stream) => stream.getTracks().map((track) => (track.stop(), track.kind)).sort().join(),
      (error) => error.name,
    )`);
  expect(await capture()).toBe('NotAllowedError');
  await turnOn(app, intiface, 'Sound');
  await expect.poll(capture).toBe('audio,video');
  await panelOf(app).getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Pattern' }).click();
  await expect.poll(capture).toBe('NotAllowedError');
});

test('Discord never hears about it', async ({ launch, intiface, discord }) => {
  const app = await launch();
  await app.button('Settings').click();
  await app.page.getByLabel('Application ID').fill('1234567890123456789');
  await app.page.keyboard.press('Enter');
  await app.page.keyboard.press('Escape');
  await turnOn(app, intiface);
  await play(app);
  await expect.poll(() => intiface.isMoving).toBe(true);
  await expect.poll(() => discord.current?.details).toBe('Gridlines');
  await app.button('Stop Devices').click();
  await app.button('Pause').click();
  await expect.poll(() => discord.current?.state).toBe('Paused • Juniper Static');
  expect(JSON.stringify(discord.activities)).not.toMatch(/haptic|intiface|buttplug|device|vibrat/i);
});
