import { type HapticsReport, type HapticsSettings, STOP_SHORTCUT } from '@shared/haptics';
import { type BrowserWindow, globalShortcut, powerMonitor, session } from 'electron';
import { connectToIntiface } from './connection';
import { HapticsManager } from './haptics-manager';

interface HapticsOptions {
  onReport: (report: HapticsReport) => void;
}

/** Joins the devices to Electron: the page, the stop shortcut and the permission to hear the computer's sound. */
export class Haptics {
  readonly manager: HapticsManager;
  #hasShortcut = false;
  #capturesSound = false;
  #window: BrowserWindow | undefined;

  constructor({ onReport }: HapticsOptions) {
    this.manager = new HapticsManager({ connect: connectToIntiface, onStatus: () => onReport(this.report) });
    powerMonitor.on('suspend', () => this.manager.rest());
  }

  get report(): HapticsReport {
    return { ...this.manager.status, hasShortcut: this.#hasShortcut };
  }

  /** Whether the page may listen to the computer's sound right now. */
  get capturesSound(): boolean {
    return this.#capturesSound;
  }

  configure(settings: HapticsSettings): void {
    this.#setCapture(settings.enabled && settings.mode === 'sound');
    if (settings.enabled && !this.#hasShortcut) {
      this.#hasShortcut = globalShortcut.register(STOP_SHORTCUT, () => this.manager.stop('button'));
    } else if (!settings.enabled && this.#hasShortcut) {
      globalShortcut.unregister(STOP_SHORTCUT);
      this.#hasShortcut = false;
    }
    if (this.#window && !this.#window.isDestroyed()) {
      // A hidden window would otherwise fall behind the music.
      this.#window.webContents.setBackgroundThrottling(!settings.enabled);
    }
    this.manager.configure(settings);
  }

  /** Stops the devices whenever the page is gone, stuck or starting over. */
  watch(window: BrowserWindow): void {
    this.#window = window;
    const rest = () => this.manager.rest();
    window.on('closed', rest);
    window.on('unresponsive', rest);
    window.webContents.on('render-process-gone', rest);
    window.webContents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
      if (isMainFrame && !isSameDocument) rest();
    });
  }

  async dispose(): Promise<void> {
    globalShortcut.unregisterAll();
    await this.manager.dispose();
  }

  #setCapture(isNeeded: boolean): void {
    if (isNeeded === this.#capturesSound) return;
    this.#capturesSound = isNeeded;
    session.defaultSession.setDisplayMediaRequestHandler(
      isNeeded
        ? (request, answer) => {
            // Chromium insists on a picture, so it gets the app's own page, which the page then drops.
            if (this.#capturesSound && request.frame?.parent === null) answer({ video: request.frame, audio: 'loopback' });
            else answer({});
          }
        : null,
    );
  }
}
