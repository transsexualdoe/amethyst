import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { CHANNELS } from '@shared/bridge';
import { makeMixes } from '@shared/mixes/make-mixes';
import { SAFE_MODE_SWITCH } from '@shared/plugins';
import * as electron from 'electron';
import { app, dialog, Menu, powerSaveBlocker, protocol, safeStorage, session, shell, type BrowserWindow, type Tray } from 'electron';
import { APP_ORIGIN, serveApp } from './app-protocol';
import { connectToDiscord } from './discord/connection';
import { isDiscordRunning } from './discord/is-running';
import { PresenceManager } from './discord/presence-manager';
import { type ComponentUpdater, prepareDrm } from './drm';
import { loadEnvironment } from './env';
import { DetailsFinder } from './files/details-finder';
import { ItunesSearch } from './files/itunes';
import { MusicBrainz } from './files/musicbrainz';
import { MusicFiles, savedLibrarySchema } from './files/music-files';
import { readSong } from './files/read-song';
import { filesScheme, serveFiles, shrink } from './files/serve';
import { SoundCloud } from './files/soundcloud';
import { Haptics } from './haptics/haptics';
import { registerIpc } from './ipc';
import { phoneLibrary } from './phone/library';
import { homeAddresses } from './phone/network';
import { PhoneAccess } from './phone/phone-access';
import { Plugins } from './plugins/plugins';
import { pluginsScheme, servePlugins } from './plugins/serve';
import { isAllowedPermission } from './security';
import { withSplash } from './splash';
import { JsonFile } from './storage/json-file';
import { countListen, Listening } from './storage/listening';
import { openCurrentLyrics, openLocalPlaylists, PlayCounts, Tempos } from './storage/library-files';
import { SettingsStore } from './storage/settings-store';
import { createTray } from './tray';
import { allowWebPlayer } from './web-player/view';
import { WebPlayer } from './web-player/web-player';
import { createMainWindow } from './window';
import { applyZoom } from './zoom';

const APP_ID = 'com.amethyst.player';
/** Questions about songs carry no cookies: this session is only kept in memory. */
const DETAILS_PARTITION = 'song-details';
/** Quitting waits this long at most for files and Discord. */
const QUIT_TIMEOUT_MS = 2_000;

let tray: Tray | undefined;
let isStarting = true;

if (!app.isPackaged && !app.commandLine.hasSwitch('user-data-dir')) {
  // Running from source must not touch the profile of an installed copy.
  app.setPath('userData', `${app.getPath('userData')}-dev`);
}
app.setAppUserModelId(APP_ID);
protocol.registerSchemesAsPrivileged([filesScheme, pluginsScheme]);

if (app.requestSingleInstanceLock()) {
  app.on('window-all-closed', () => {
    // The small window of the first start closes before the main one opens.
    if (!isStarting && !tray) app.quit();
  });
  app
    .whenReady()
    .then(start)
    .catch((error: unknown) => {
      console.error(error);
      dialog.showErrorBox('Amethyst could not start', error instanceof Error ? error.message : String(error));
      app.exit(1);
    });
} else {
  app.quit();
}

async function start(): Promise<void> {
  hideDefaultMenu();
  const environment = loadEnvironment();
  const userData = app.getPath('userData');
  const devServer = app.isPackaged ? undefined : process.env['ELECTRON_RENDERER_URL'];
  const appOrigin = devServer ? new URL(devServer).origin : APP_ORIGIN;

  const [settings, playCounts, listening, tempos, plugins, drm] = await Promise.all([
    SettingsStore.open({
      path: join(userData, 'settings.json'),
      environment: environment,
      cipher: {
        isAvailable: () => safeStorage.isEncryptionAvailable(),
        encrypt: (text) => safeStorage.encryptString(text),
        decrypt: (data) => safeStorage.decryptString(data),
      },
    }),
    PlayCounts.open(join(userData, 'plays.json')),
    Listening.open(join(userData, 'listening.json')),
    Tempos.open(join(userData, 'tempos.json')),
    Plugins.open({
      folder: join(userData, 'plugins'),
      statePath: join(userData, 'plugins.json'),
      appVersion: app.getVersion(),
      isSafeMode: app.commandLine.hasSwitch(SAFE_MODE_SWITCH),
      discard: (path) => shell.trashItem(path),
    }),
    withSplash(prepareDrm((electron as { components?: ComponentUpdater }).components)),
  ]);
  const playlists = openLocalPlaylists(join(userData, 'playlists.json'));

  const currentLyrics = openCurrentLyrics(join(userData, 'current-lyrics.json'));

  let mainWindow: BrowserWindow | undefined;
  const send = (channel: string, value: unknown) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, value);
  };
  const haptics = new Haptics({ onReport: (report) => send(CHANNELS.hapticsStatus, report) });
  const presence = new PresenceManager({
    connect: (options) => connectToDiscord({ ...options, socketPath: environment.discordSocketPath }),
    onStatus: (status) => send(CHANNELS.presenceStatus, status),
  });

  const files = await MusicFiles.open(join(userData, 'files.json'), {
    onChange: (report) => {
      send(CHANNELS.filesChanged, report);
      if (report.scan === null) details.wake();
    },
    read: readSong,
  });
  const itunes = new ItunesSearch({ fetch: askAboutSong, country: app.getLocaleCountryCode() });
  const soundCloud = new SoundCloud({ fetch: askAboutSong });
  const musicBrainz = new MusicBrainz({ fetch: askAboutSong, version: app.getVersion() });
  const details = new DetailsFinder({
    files,
    search: (term) => itunes.search(term),
    findUpload: (id) => soundCloud.find(id),
    findCover: (track) => musicBrainz.findCover(track),
  });
  const library = new JsonFile(join(userData, 'itunes-library.json'), { schema: savedLibrarySchema, fallback: () => null });
  files.setLibrary(await library.read(), { isNew: false });
  const webPlayer = new WebPlayer({ onState: (state) => send(CHANNELS.webPlayerState, state) });

  const renderer = join(import.meta.dirname, '../renderer');
  const host = app.isPackaged ? undefined : process.env['AMETHYST_PHONE_HOST'];
  const port = app.isPackaged ? undefined : process.env['AMETHYST_PHONE_PORT'];
  const phone = new PhoneAccess({
    root: renderer,
    path: join(userData, 'phones.json'),
    host,
    port: Number(port ?? 47800),
    addresses: () => host ? [host] : homeAddresses(networkInterfaces()),
    find: (id) => files.find(id),
    shrink,
    library: async () => {
      const tracks = files.report.tracks ?? [];
      const mixes = makeMixes(tracks, { history: listening.all(), playCounts: playCounts.all(), now: new Date() });
      return phoneLibrary(tracks, await playlists.read(), mixes);
    },
    onHeard: async (key, event) => {
      const total = await countListen({ playCounts, listening }, key, event);
      send(CHANNELS.heardOnPhone, { key, event, total });
    },
    power: powerSaveBlocker,
    onReport: (report) => {
      if (report.state === 'on') {
        tray ??= createTray(join(renderer, 'apple-touch-icon.png'), openWindow);
      } else {
        tray?.destroy();
        tray = undefined;
      }
      send(CHANNELS.phoneStatus, report);
    },
  });

  if (!devServer) serveApp(renderer);
  serveFiles(files, appOrigin);
  servePlugins(plugins, appOrigin);
  limitPermissions(appOrigin, haptics);
  const applyTextSize = () => {
    if (mainWindow) applyZoom(mainWindow, settings.public.appearance.textSize);
  };
  registerIpc({
    appOrigin, applyTextSize,
    isDiscordRunning: () => isDiscordRunning(environment.discordSocketPath),
    currentLyrics, details, drm, files, haptics, library, listening, phone, playCounts, playlists,
    plugins, presence, settings, tempos, webPlayer,
  });
  finishBeforeQuitting([
    () => phone.dispose(),
    async () => details.dispose(),
    () => haptics.dispose(),
    () => presence.dispose(),
    () => settings.settled(),
    () => playCounts.settled(),
    () => listening.settled(),
    () => playlists.settled(),
    () => currentLyrics.write(null),
    () => tempos.settled(),
    () => files.settled(),
    () => plugins.settled(),
    () => library.settled(),
  ]);

  const icon = join(app.getAppPath(), 'build/icon.png');
  app.on('second-instance', openWindow);
  openWindow();
  isStarting = false;
  phone.configure(settings.public.phone);
  presence.configure(settings.public.discord);
  haptics.configure(settings.public.haptics);
  details.configure({ enabled: settings.public.files.lookUp });

  function openWindow(): void {
    if (mainWindow?.isDestroyed()) {
      // With the web player open, `closed` comes a moment later. Its cleanup must not reach the next window.
      mainWindow.once('closed', openWindow);
      return;
    }
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
      return;
    }
    mainWindow = createMainWindow({
      url: devServer ?? `${APP_ORIGIN}/`,
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      icon: !app.isPackaged && existsSync(icon) ? icon : undefined,
      saved: settings.window,
      save: (state) => void settings.saveWindow(state),
    });
    mainWindow.on('closed', () => {
      mainWindow = undefined;
      webPlayer.forget();
      presence.publish(null);
      void currentLyrics.write(null).catch(() => console.warn('Could not clear the current lyrics.'));
    });
    allowWebPlayer({
      window: mainWindow,
      player: webPlayer,
      isOn: () => settings.public.webPlayer.enabled,
      onStopShortcut: () => haptics.manager.stop('button'),
    });
    haptics.watch(mainWindow);
    mainWindow.on('resize', applyTextSize);
    mainWindow.webContents.on('did-finish-load', applyTextSize);
  }
}

function askAboutSong(url: string, init?: RequestInit): Promise<Response> {
  return session.fromPartition(DETAILS_PARTITION).fetch(url, init);
}

/** macOS needs a menu for copy, paste and quit. Elsewhere it is only in the way. */
function hideDefaultMenu(): void {
  if (process.platform !== 'darwin' && app.isPackaged) Menu.setApplicationMenu(null);
}

function limitPermissions(appOrigin: string, haptics: Haptics): void {
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow) => {
    allow(isAllowedPermission(permission, contents.getURL(), appOrigin, haptics));
  });
  session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) =>
    isAllowedPermission(permission, requestingOrigin, appOrigin, haptics),
  );
}

function finishBeforeQuitting(tasks: (() => Promise<void>)[]): void {
  let finished = false;
  app.on('will-quit', (event) => {
    if (finished) return;
    event.preventDefault();
    const timeout = new Promise((resolve) => setTimeout(resolve, QUIT_TIMEOUT_MS));
    void Promise.race([Promise.allSettled(tasks.map((task) => task())), timeout]).then(() => {
      finished = true;
      // Electron ignores this while it is still busy with the event above, and would then never quit.
      setImmediate(() => app.quit());
    });
  });
}
