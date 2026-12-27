import { type BrowserWindow, shell, type WebContents } from 'electron';
import { isAppleUrl, popupPolicy } from './security';

interface PopupOptions {
  /** The window a popup belongs to. */
  parent: BrowserWindow;
  contents: WebContents;
  /** Says where a link that wants a new window may open. */
  policy: (url: string) => 'inside' | 'browser' | 'refuse';
}

/** Lets a page open Apple's sign-in in a window of its own, and sends other links to the browser. */
export function handlePopups({ parent, contents, policy }: PopupOptions): void {
  contents.setWindowOpenHandler(({ url }) => {
    const answer = policy(url);
    if (answer === 'browser') void shell.openExternal(url);
    if (answer !== 'inside') return { action: 'deny' };
    return {
      action: 'allow',
      overrideBrowserWindowOptions: {
        parent,
        width: 720,
        height: 760,
        resizable: true,
        minimizable: false,
        fullscreenable: false,
        autoHideMenuBar: true,
        title: 'Apple',
        backgroundColor: '#ffffff',
        // The preload stays with the main page: this window shows Apple's site.
        webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
      },
    };
  });

  contents.on('did-create-window', (popup) => {
    popup.removeMenu();
    popup.webContents.on('will-navigate', (event) => {
      if (!isAppleUrl(event.url)) event.preventDefault();
    });
    popup.webContents.on('will-redirect', (event) => {
      if (event.isMainFrame && !isAppleUrl(event.url)) event.preventDefault();
    });
    popup.webContents.setWindowOpenHandler(({ url }) => {
      if (popupPolicy(url) !== 'refuse') void shell.openExternal(url);
      return { action: 'deny' };
    });
    // There is no address bar, so the title says whose site is asking.
    popup.on('page-title-updated', (event, title) => {
      event.preventDefault();
      popup.setTitle(`${title} — ${new URL(popup.webContents.getURL()).host}`);
    });
  });
}
