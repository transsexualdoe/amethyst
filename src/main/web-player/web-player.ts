import { WEB_PLAYER_URL, type WebPlayerCommand, type WebPlayerState } from '@shared/web-player';
import { commandScript, parsePageState, READ_PAGE } from './page-state';

/** The part of Electron's `WebContents` this needs. */
export interface WebPage {
  getURL(): string;
  executeJavaScript(script: string, userGesture?: boolean): Promise<unknown>;
}

const READ_EVERY_MS = 200;
/** A page that takes longer than this hangs, and counts as silent. */
const PATIENCE_MS = 1_000;
const HOST = new URL(WEB_PLAYER_URL).host;

/** Watches the player on Apple's page and passes commands to it. */
export class WebPlayer {
  readonly #onState: (state: WebPlayerState | null) => void;
  #page: WebPage | null = null;
  #timer: NodeJS.Timeout | undefined;
  /** Whether the last thing said was that there is nothing. */
  #isSilent = false;

  constructor({ onState }: { onState: (state: WebPlayerState | null) => void }) {
    this.#onState = onState;
  }

  follow(page: WebPage): void {
    this.forget();
    this.#page = page;
    this.#isSilent = false;
    this.#readSoon(page);
  }

  /** Call this when the page is closed, has crashed or starts over. */
  forget(): void {
    clearTimeout(this.#timer);
    if (!this.#page) return;
    this.#page = null;
    this.#say(null);
  }

  control(command: WebPlayerCommand): void {
    if (!this.#page || !showsPlayer(this.#page)) return;
    // Browsers let a page start sound only after a click, so this counts as one.
    this.#page.executeJavaScript(commandScript(command), true).catch(() => undefined);
  }

  #readSoon(page: WebPage): void {
    this.#timer = setTimeout(() => void this.#read(page), READ_EVERY_MS);
  }

  async #read(page: WebPage): Promise<void> {
    const answer = showsPlayer(page) ? await withinPatience(page.executeJavaScript(READ_PAGE)) : null;
    if (this.#page !== page) return;
    this.#say(parsePageState(answer, Date.now()));
    this.#readSoon(page);
  }

  #say(state: WebPlayerState | null): void {
    if (state === null && this.#isSilent) return;
    this.#isSilent = state === null;
    this.#onState(state);
  }
}

/** Signing in leads to other pages of Apple's, where nothing may be run. */
function showsPlayer(page: WebPage): boolean {
  const url = page.getURL();
  return URL.canParse(url) && new URL(url).protocol === 'https:' && new URL(url).host === HOST;
}

async function withinPatience(answer: Promise<unknown>): Promise<unknown> {
  let timer: NodeJS.Timeout | undefined;
  const patience = new Promise<null>((resolve) => {
    timer = setTimeout(resolve, PATIENCE_MS, null);
  });
  try {
    return await Promise.race([answer.catch(() => null), patience]);
  } finally {
    clearTimeout(timer);
  }
}
