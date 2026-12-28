import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron, type ElectronApplication, expect, type Locator, type Page, test as base } from '@playwright/test';
import { FakeDiscord, privateSocketPath } from '../../support/fake-discord';
import { type AppleOptions, FakeApple } from './apple';

const PROJECT = join(import.meta.dirname, '../../..');
/** Milliseconds to wait for anything on the page. */
const PATIENCE = 8_000;

/** What the app saves once the question about Discord was answered with yes. */
const SETTINGS = { discord: { enabled: true, isDecided: true }, lyrics: { useLrclib: false } };

const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const seconds = (date: number) => Math.floor(date / 1_000);

/** Looks like a real developer token. Only the stand-in for Apple would accept it. */
export function developerToken({ days = 150 }: { days?: number } = {}): string {
  const claims = {
    iss: 'TEAM123456',
    iat: seconds(Date.now()) - 60,
    exp: seconds(Date.now() + days * 86_400_000),
  };
  return `${encode({ alg: 'ES256', kid: 'KEY1234567' })}.${encode(claims)}.${'c2ln'.repeat(20)}`;
}

export interface LaunchOptions extends AppleOptions {
  /** Whether Discord is open on the PC. */
  hasDiscord?: boolean;
  /** Starts with a developer token already saved. */
  isSetUp?: boolean;
  /** Starts as on a new PC, where the question about Discord is still open. Otherwise the answer was yes. */
  isNew?: boolean;
  /** Signs in before the test starts. */
  isSignedIn?: boolean;
  /** Really plays through the speakers, which capturing the sound needs. */
  isAudible?: boolean;
  /** Acts out the first start, when Widevine still has to be downloaded. */
  downloadsWidevine?: boolean;
}

/** One running copy of the app, with a profile of its own. */
export class RunningApp {
  readonly apple: FakeApple;
  readonly profile: string;
  readonly discordPath: string;
  /** Errors from the page; every test checks at the end that there are none. */
  readonly errors: string[] = [];
  readonly #arguments: string[];
  #app: ElectronApplication | undefined;
  #page: Page | undefined;

  constructor(profile: string, discordPath: string, options: LaunchOptions) {
    this.#arguments = [
      '-r',
      join(import.meta.dirname, 'web-player.cjs'),
      ...(options.downloadsWidevine ? ['-r', join(import.meta.dirname, 'slow-widevine.cjs')] : []),
      '.',
      `--user-data-dir=${profile}`,
      ...(options.isAudible ? [] : ['--mute-audio']),
    ];
    this.profile = profile;
    this.discordPath = discordPath;
    this.apple = new FakeApple(options);
  }

  get page(): Page {
    return this.#page!;
  }

  get electron(): ElectronApplication {
    return this.#app!;
  }

  async start(more: string[] = []): Promise<Page> {
    this.#app = await _electron.launch({
      args: [...this.#arguments, ...more],
      cwd: PROJECT,
      env: {
        ...(process.env as Record<string, string>),
        // Empty values win over a developer's own .env file.
        APPLE_DEVELOPER_TOKEN: '',
        DISCORD_CLIENT_ID: '',
        DISCORD_IPC_PATH: this.discordPath,
        AMETHYST_PHONE_HOST: '127.0.0.1',
        AMETHYST_PHONE_PORT: '0',
      },
    });
    this.#app.context().setDefaultTimeout(PATIENCE);
    await this.apple.attach(this.#app.context());
    const isMain = (page: Page) => page.url().startsWith('http://amethyst.localhost');
    this.#page =
      this.#app.windows().find(isMain) ??
      (await this.#app.waitForEvent('window', { predicate: isMain, timeout: PATIENCE }));
    this.#page.on('pageerror', (error) => this.errors.push(String(error)));
    this.#page.on('console', (message) => {
      // Chromium also reports every answer such as 404 here, which is normal.
      if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) {
        this.errors.push(message.text());
      }
    });
    return this.#page;
  }

  async stop(): Promise<void> {
    await this.#app?.close();
    this.#app = undefined;
  }

  /** Ends it like the task manager does, even when its page hangs. */
  async kill(): Promise<void> {
    const main = this.#app!.process();
    const ended = new Promise((resolve) => main.once('exit', resolve));
    // On its own, the process of a page that hangs would go on.
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(main.pid), '/T', '/F']);
    else main.kill('SIGKILL');
    await ended;
    this.#app = undefined;
  }

  /** Quits and starts again with the same profile. */
  async restart(): Promise<Page> {
    await this.stop();
    return this.start();
  }

  async setUp(): Promise<void> {
    await this.openAdvancedSettings();
    await this.page.getByLabel('Apple developer token').fill(developerToken());
    await this.button('Save and Connect').click();
    await expect(this.sidebar.getByRole('button', { name: 'Listen Now' })).toBeVisible();
    await this.page.keyboard.press('Escape');
    await this.open('Listen Now');
    await expect(this.page.getByRole('heading', { name: 'Listen Now' })).toBeVisible();
  }

  /** Opens Settings with the technical part unfolded. */
  async openAdvancedSettings(): Promise<void> {
    await this.button('Settings').click();
    await this.button('Advanced').click();
  }

  /** The sidebar button of Apple's own page, which a developer token renames. */
  get webPlayerButton(): Locator {
    return this.sidebar.getByRole('button', { name: /^(Apple Music|Web Player)$/ });
  }

  /** Runs code in the stand-in for Apple's web player, which Playwright cannot reach itself. */
  inWebPlayer<T>(script: string): Promise<T> {
    return this.electron.evaluate(async ({ webContents }, code) => {
      const view = webContents.getAllWebContents().find((contents) => contents.getType() === 'webview');
      if (!view) throw new Error('The web player is not open');
      return view.executeJavaScript(code, true) as Promise<T>;
    }, script) as Promise<T>;
  }

  /** Clicks a button on that page. */
  async pressInWebPlayer(id: string): Promise<void> {
    await this.inWebPlayer(`void document.getElementById('${id}').click()`);
  }

  async openWebPlayer(): Promise<void> {
    await this.webPlayerButton.click();
    await expect
      .poll(() => this.inWebPlayer('document.querySelector("h1")?.textContent').catch(() => null))
      .toBe('Stand-in for Apple Music');
  }

  /** Opens Apple's sign-in window, which the stand-in for Apple fills. */
  async openSignIn(): Promise<Page> {
    const popup = this.electron.waitForEvent('window', { timeout: PATIENCE });
    await this.page.getByRole('button', { name: 'Sign In Playing previews only' }).click();
    return popup;
  }

  async signIn(): Promise<void> {
    await (await this.openSignIn()).getByRole('button', { name: 'Continue' }).click();
    await expect(this.page.getByRole('button', { name: /^Apple Music (Signed in|No subscription)$/ })).toBeVisible();
  }

  /** Goes to one of the pages in the sidebar. */
  async open(name: string): Promise<void> {
    await this.sidebar.getByRole('button', { name, exact: true }).click();
  }

  get sidebar(): Locator {
    return this.page.getByRole('navigation', { name: 'Main' });
  }

  /** The panel at the top that names the current song. */
  get display(): Locator {
    return this.page.getByRole('region', { name: 'Now playing' });
  }

  button(name: string): Locator {
    return this.page.getByRole('button', { name, exact: true });
  }

  table(name: string): Locator {
    return this.page.getByRole('grid', { name, exact: true });
  }

  row(table: string, title: string): Locator {
    return this.table(table).locator('[data-row]').filter({ hasText: title });
  }

  /** Opens an album from the shelf on the first page. */
  async openAlbum(title: string): Promise<void> {
    await this.page.getByRole('region', { name: 'Top Albums' }).getByRole('button', { name: title }).first().click();
    await expect(this.page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  }

  async resize(width: number, height: number): Promise<void> {
    // Not simply the first window: Apple's sign-in window takes a moment to close.
    const window = await this.electron.browserWindow(this.page);
    await window.evaluate((it, size) => it.setContentSize(size.width, size.height), { width, height });
    // Larger text makes the page's own pixels fewer than the window's.
    await expect
      .poll(() =>
        window.evaluate((it) => {
          const [wide, high] = it.getContentSize();
          return [wide, high];
        }),
      )
      .toEqual([width, height]);
    await expect
      .poll(async () => {
        const zoom = await window.evaluate((it) => it.webContents.getZoomFactor());
        return Math.abs((await this.page.evaluate<number>('innerWidth')) * zoom - width);
      })
      .toBeLessThan(2);
  }

  async openLibraryAlbum(title: string): Promise<void> {
    await this.open('Albums');
    await this.page.getByRole('main').getByRole('button', { name: title }).first().click();
    await expect(this.page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
  }

  /** Picks a command from the menu of a song, or from a menu inside it. */
  async choose(target: Locator, ...path: string[]): Promise<void> {
    await target.click({ button: 'right' });
    for (const label of path) await this.page.getByRole('menuitem', { name: label, exact: true }).click();
  }

  /** What MusicKit itself says, to check that the page is telling the truth. */
  async musicKit<T>(expression: string): Promise<T> {
    // The page can be used a little before MusicKit has loaded.
    await expect.poll(() => this.page.evaluate('Boolean(globalThis.MusicKit?.getInstance())')).toBe(true);
    return this.page.evaluate<T>(`((music) => ${expression})(MusicKit.getInstance())`);
  }

  /** The songs in MusicKit's queue from the current one on. */
  queued(): Promise<string[]> {
    return this.musicKit('music.queue.items.slice(music.queue.position).map((item) => item.title)');
  }
}

/** The texts of one column of a song table, from top to bottom. */
export async function columnOf(table: Locator, name: string): Promise<string[]> {
  const headings = await table.getByRole('columnheader').allInnerTexts();
  const index = headings.findIndex((text) => text.trim() === name);
  const cells = await table.locator(`[data-row] > :nth-child(${index + 1})`).allInnerTexts();
  return cells.map((text) => text.split('\n')[0]!.trim());
}

interface Fixtures {
  launch: (options?: LaunchOptions) => Promise<RunningApp>;
  discord: FakeDiscord;
}

export const test = base.extend<Fixtures>({
  discord: async ({}, use) => {
    const discord = await FakeDiscord.start();
    await use(discord);
    await discord.stop();
  },

  launch: async ({ discord }, use, testInfo) => {
    const running: RunningApp[] = [];
    await use(async (options = {}) => {
      const profile = await mkdtemp(join(tmpdir(), 'amethyst-e2e-'));
      const app = new RunningApp(profile, options.hasDiscord === false ? privateSocketPath() : discord.path, options);
      running.push(app);
      if (!options.isNew) await writeFile(join(profile, 'settings.json'), JSON.stringify(SETTINGS));
      await app.start();
      if (options.isSetUp ?? true) await app.setUp();
      if (options.isSignedIn) await app.signIn();
      return app;
    });
    for (const app of running) {
      if (testInfo.status !== testInfo.expectedStatus) {
        // A timeout during startup can leave no page. Still close the temporary app.
        const screenshot = await app.page?.screenshot().catch(() => null);
        if (screenshot) await testInfo.attach('window', { body: screenshot, contentType: 'image/png' });
      }
      await app.stop();
      await rm(app.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  },
});

export { expect };
