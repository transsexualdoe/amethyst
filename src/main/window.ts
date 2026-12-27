import { CHANNELS } from '@shared/bridge';
import { TITLE_BAR_HEIGHT } from '@shared/layout';
import { BrowserWindow, screen, type BrowserWindowConstructorOptions, type WebContents } from 'electron';
import { handlePopups } from './popups';
import { isAppUrl, popupPolicy } from './security';
import type { WindowState } from './storage/settings-store';
import { restoreBounds } from './window-state';

const BACKGROUND = '#0b0a10';
const SAVE_DELAY_MS = 400;
/** A page that crashes again this soon is left alone instead of reloading forever. */
const CRASH_LOOP_MS = 20_000;

interface MainWindowOptions {
  url: string;
  preload: string;
  icon: string | undefined;
  saved: WindowState | undefined;
  save: (state: WindowState) => void;
}

export function createMainWindow(options: MainWindowOptions): BrowserWindow {
  const { url, preload, icon, saved, save } = options;
  const appOrigin = new URL(url).origin;
  const primary = screen.getPrimaryDisplay();
  const others = screen.getAllDisplays().filter((display) => display.id !== primary.id);

  const window = new BrowserWindow({
    ...restoreBounds(saved, [primary, ...others].map((display) => display.workArea)),
    minWidth: 980,
    minHeight: 600,
    show: false,
    title: 'Amethyst',
    backgroundColor: BACKGROUND,
    ...(icon && { icon }),
    ...titleBar(),
    webPreferences: {
      preload,
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      // For Apple's web player only, see `allowWebPlayer`.
      webviewTag: true,
      // Songs follow each other without a click in between.
      autoplayPolicy: 'no-user-gesture-required',
    },
  });

  window.once('ready-to-show', () => {
    if (saved?.maximized) window.maximize();
    window.show();
  });

  rememberPosition(window, save);
  guardNavigation(window.webContents, appOrigin);
  handlePopups({
    parent: window,
    contents: window.webContents,
    policy: (url) => {
      const answer = popupPolicy(url);
      return answer === 'sign-in' ? 'inside' : answer;
    },
  });
  recoverFromCrashes(window.webContents);
  window.on('app-command', (_event, command) => {
    if (command === 'browser-backward') window.webContents.send(CHANNELS.historyCommand, 'back');
    if (command === 'browser-forward') window.webContents.send(CHANNELS.historyCommand, 'forward');
  });

  void window.loadURL(url);
  return window;
}

/** The page draws its own title bar; the system draws the window buttons. */
function titleBar(): BrowserWindowConstructorOptions {
  if (process.platform === 'darwin') {
    return { titleBarStyle: 'hidden', trafficLightPosition: { x: 18, y: 22 } };
  }
  return {
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#cdc6da', height: TITLE_BAR_HEIGHT },
  };
}

function rememberPosition(window: BrowserWindow, save: (state: WindowState) => void): void {
  let timer: NodeJS.Timeout | undefined;
  const saveNow = () => {
    clearTimeout(timer);
    if (!window.isMinimized()) save({ ...window.getNormalBounds(), maximized: window.isMaximized() });
  };
  const saveSoon = () => {
    clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_DELAY_MS);
  };
  window.on('resize', saveSoon);
  window.on('move', saveSoon);
  window.on('close', saveNow);
}

function guardNavigation(contents: WebContents, appOrigin: string): void {
  contents.on('will-navigate', (event) => {
    if (!isAppUrl(event.url, appOrigin)) event.preventDefault();
  });
}

function recoverFromCrashes(contents: WebContents): void {
  let lastCrash = 0;
  contents.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    console.error(`The page stopped working (${details.reason}).`);
    const now = Date.now();
    if (now - lastCrash > CRASH_LOOP_MS) contents.reload();
    lastCrash = now;
  });
}
