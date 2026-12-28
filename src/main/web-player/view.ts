import { WEB_PLAYER_PARTITION } from '@shared/web-player';
import { type BrowserWindow, session, shell, type WebContents } from 'electron';
import { handlePopups } from '../popups';
import { isAllowedToWebPlayer, isWebPlayerView, webPlayerLink } from '../security';
import type { WebPlayer } from './web-player';

/** The app's purple in the places where Apple uses its own accent colour. */
const PURPLE = `:root, :root * {
  --keyColor: #c084fc !important;
  --keyColor-rgb: 192, 132, 252 !important;
  --keyColorBG: #c084fc !important;
  --musicKeyColor: #c084fc !important;
  --systemAccentBG: #c084fc !important;
}`;

interface WebPlayerViewOptions {
  window: BrowserWindow;
  player: WebPlayer;
  /** Whether the listener wants the web player at all. */
  isOn: () => boolean;
  /** Called for the stop shortcut, which the app's page cannot hear while Apple's page has the focus. */
  onStopShortcut: () => void;
}

/** Lets the window show Apple's web player in a `<webview>`, and nothing else in one. */
export function allowWebPlayer({ window, player, isOn, onStopShortcut }: WebPlayerViewOptions): void {
  const partition = session.fromPartition(WEB_PLAYER_PARTITION);
  partition.setPermissionRequestHandler((contents, permission, allow) => {
    allow(isAllowedToWebPlayer(permission, contents.getURL()));
  });
  partition.setPermissionCheckHandler((_contents, permission, origin) => isAllowedToWebPlayer(permission, origin));
  partition.on('will-download', blockDownload);
  window.once('closed', () => partition.removeListener('will-download', blockDownload));

  window.webContents.on('will-attach-webview', (event, preferences, view) => {
    if (!isOn() || !isWebPlayerView(view)) {
      event.preventDefault();
      return;
    }
    // Whatever the page asked for, Apple's site gets no part of the app.
    delete preferences.preload;
    Object.assign(preferences, {
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      // The next song has to start on time while the window is hidden.
      backgroundThrottling: false,
    });
  });

  window.webContents.on('did-attach-webview', (_event, page) => {
    keepOnAppleSites(page);
    handlePopups({
      parent: window,
      contents: page,
      policy: (url) => {
        const answer = webPlayerLink(url);
        return answer === 'stay' ? 'inside' : answer;
      },
    });
    page.on('before-input-event', (_input, { type, key, control, shift }) => {
      if (type === 'keyDown' && key === 'F12' && control && shift) onStopShortcut();
    });

    page.on('dom-ready', () => {
      void page.insertCSS(PURPLE);
      player.follow(page);
    });
    page.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) player.forget();
    });
    page.on('render-process-gone', () => player.forget());
    page.on('destroyed', () => player.forget());
  });
}

function blockDownload(event: Electron.Event): void {
  event.preventDefault();
}

function keepOnAppleSites(page: WebContents): void {
  page.on('will-navigate', guardLink);
  page.on('will-redirect', guardLink);
}

function guardLink(event: { url: string; isMainFrame: boolean; preventDefault: () => void }): void {
  const answer = webPlayerLink(event.url);
  if (!event.isMainFrame || answer === 'stay') return;
  event.preventDefault();
  if (answer === 'browser') void shell.openExternal(event.url);
}
