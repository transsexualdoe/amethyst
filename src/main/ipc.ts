import { CHANNELS, type Bootstrap, type DrmStatus, type TokenResult } from '@shared/bridge';
import type { CurrentLyrics } from '@shared/current-lyrics';
import { cleanDeveloperToken } from '@shared/developer-token';
import type { LibraryChoice } from '@shared/files';
import type { LocalPlaylist } from '@shared/local-playlists';
import type { ImportResult, PluginsReport } from '@shared/plugins';
import type { PublicSettings } from '@shared/settings';
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import { z } from 'zod';
import type { DetailsFinder } from './files/details-finder';
import { parseItunesLibrary } from './files/itunes-library';
import type { MusicFiles, SavedLibrary } from './files/music-files';
import type { Haptics } from './haptics/haptics';
import type { PresenceManager } from './discord/presence-manager';
import type { PhoneAccess } from './phone/phone-access';
import type { Plugins } from './plugins/plugins';
import {
  currentLyricsSchema,
  developerTokenSchema,
  externalUrlSchema,
  folderPathSchema,
  hapticLevelSchema,
  localPlaylistsSchema,
  lookupSchema,
  playbackSnapshotSchema,
  playCountKeySchema,
  pluginDataSchema,
  pluginIdSchema,
  pluginSourceSchema,
  pluginTurnSchema,
  settingsPatchSchema,
  tempoEntrySchema,
  webPlayerCommandSchema,
} from './schemas';
import { isTrustedSender } from './security';
import type { JsonFile } from './storage/json-file';
import { countListen, type Listening } from './storage/listening';
import type { PlayCounts, Tempos } from './storage/library-files';
import type { SettingsStore } from './storage/settings-store';
import type { WebPlayer } from './web-player/web-player';

export interface Services {
  appOrigin: string;
  /** Draws the window at the chosen text size. */
  applyTextSize: () => void;
  isDiscordRunning: () => Promise<boolean>;
  currentLyrics: JsonFile<CurrentLyrics | null>;
  details: DetailsFinder;
  drm: DrmStatus;
  files: MusicFiles;
  haptics: Haptics;
  /** The library exported from iTunes. */
  library: JsonFile<SavedLibrary>;
  listening: Listening;
  phone: PhoneAccess;
  playCounts: PlayCounts;
  playlists: JsonFile<LocalPlaylist[]>;
  plugins: Plugins;
  presence: PresenceManager;
  settings: SettingsStore;
  tempos: Tempos;
  webPlayer: WebPlayer;
}

/** Answers the page. Every message is checked for who sent it and what is in it. */
export function registerIpc(services: Services): void {
  const { appOrigin, applyTextSize, isDiscordRunning, currentLyrics, details, drm, files, haptics, library, listening, phone, playCounts, playlists,
    plugins, presence, settings, tempos, webPlayer } = services;

  function handle<Input, Output>(
    channel: string,
    schema: z.ZodType<Input>,
    respond: (input: Input) => Output | Promise<Output>,
  ): void {
    ipcMain.handle(channel, (event, input: unknown) => {
      if (!isTrustedSender(event.senderFrame, appOrigin)) throw new Error(`Refused “${channel}” from an unknown page.`);
      return respond(schema.parse(input));
    });
  }

  handle(CHANNELS.bootstrap, z.undefined(), async (): Promise<Bootstrap> => {
    await plugins.begin();
    return {
      appVersion: app.getVersion(),
      platform: process.platform === 'win32' || process.platform === 'darwin' ? process.platform : 'linux',
      settings: settings.public,
      developerToken: settings.developerToken,
      presence: presence.status,
      isDiscordRunning: await isDiscordRunning(),
      drm,
      playlists: await playlists.read(),
      phone: phone.report,
      playCounts: playCounts.all(),
      listening: listening.all(),
      haptics: haptics.report,
      tempos: tempos.all(),
      files: files.report,
      plugins: plugins.report,
    };
  });

  handle(CHANNELS.updateSettings, settingsPatchSchema, async (patch): Promise<PublicSettings> => {
    // Stopping a transfer must not depend on a successful settings write.
    if (patch.phone?.enabled === false) phone.configure(patch.phone);
    await settings.update(patch);
    if (patch.phone?.enabled) phone.configure(settings.public.phone);
    presence.configure(settings.public.discord);
    haptics.configure(settings.public.haptics);
    details.configure({ enabled: settings.public.files.lookUp });
    applyTextSize();
    return settings.public;
  });

  handle(CHANNELS.saveDeveloperToken, developerTokenSchema, async (token): Promise<TokenResult> => {
    await settings.saveDeveloperToken(token && cleanDeveloperToken(token));
    return { settings: settings.public, developerToken: settings.developerToken };
  });

  handle(CHANNELS.savePlaylists, localPlaylistsSchema, (next) => playlists.write(next));
  handle(CHANNELS.countPlay, playCountKeySchema, (key) => countListen(services, key, 'played'));
  handle(CHANNELS.countSkip, playCountKeySchema, async (key) => void (await countListen(services, key, 'skipped')));
  handle(CHANNELS.reconnectPresence, z.undefined(), () => presence.reconnect());
  handle(CHANNELS.removePhone, z.uuid(), (id) => phone.removePhone(id));
  handle(CHANNELS.newPhoneCode, z.undefined(), () => phone.newCode());
  handle(CHANNELS.resumeHaptics, z.undefined(), () => haptics.manager.resume());
  handle(CHANNELS.reconnectHaptics, z.undefined(), () => haptics.manager.reconnect());
  handle(CHANNELS.scanForDevices, z.undefined(), () => haptics.manager.scan());
  handle(CHANNELS.saveTempo, tempoEntrySchema, ({ key, tempo }) => tempos.save(key, tempo));
  handle(CHANNELS.chooseMusicFolder, z.undefined(), async (): Promise<boolean> => {
    const options: Electron.OpenDialogOptions = {
      title: 'Choose a folder with music',
      buttonLabel: 'Add Folder',
      defaultPath: app.getPath('music'),
      properties: ['openDirectory'],
    };
    const folder = await choose(options);
    if (!folder) return false;
    // Reading a big folder takes a while, and reports on itself.
    void files.addFolder(folder);
    return true;
  });
  handle(CHANNELS.addDefaultMusicFolder, z.undefined(), (): boolean => {
    // The page cannot name the folder, so it cannot make Amethyst read just any.
    const folder = app.getPath('music');
    if (!existsSync(folder)) return false;
    void files.addFolder(folder);
    return true;
  });
  handle(CHANNELS.removeMusicFolder, folderPathSchema, (path) => files.removeFolder(path));
  handle(CHANNELS.rescanMusic, z.undefined(), () => files.scan());
  handle(CHANNELS.lookUpDetails, lookupSchema, ({ id, lookup }) => files.setLookup(id, lookup));
  handle(CHANNELS.chooseLibraryFile, z.undefined(), async (): Promise<LibraryChoice> => {
    const path = await choose({
      title: 'Choose a library exported from iTunes',
      buttonLabel: 'Use Library',
      defaultPath: app.getPath('downloads'),
      filters: [{ name: 'iTunes library', extensions: ['xml'] }],
      properties: ['openFile'],
    });
    if (!path) return 'cancelled';
    let next: SavedLibrary;
    try {
      next = { name: basename(path), songs: parseItunesLibrary(await readFile(path, 'utf8')) };
    } catch (error) {
      console.warn('The iTunes library could not be read:', error);
      return 'unreadable';
    }
    // A copy is kept, because the listener may delete the file.
    await library.write(next);
    files.setLibrary(next);
    return 'chosen';
  });
  handle(CHANNELS.forgetLibraryFile, z.undefined(), async () => {
    await library.write(null);
    files.setLibrary(null);
  });
  handle(CHANNELS.controlWebPlayer, webPlayerCommandSchema, (command) => webPlayer.control(command));

  /** Changes something about the plugins, and answers with how they are then. */
  const change = async (work: Promise<void>): Promise<PluginsReport> => {
    await work;
    return plugins.report;
  };
  handle(CHANNELS.allowPlugins, z.boolean(), (isAllowed) => change(plugins.allow(isAllowed)));
  handle(CHANNELS.turnPlugin, pluginTurnSchema, ({ id, isOn }) => change(plugins.turn(id, isOn)));
  handle(CHANNELS.removePlugin, pluginIdSchema, (id) => change(plugins.remove(id)));
  handle(CHANNELS.rescanPlugins, z.undefined(), () => change(plugins.scan()));
  handle(CHANNELS.importPlugin, pluginSourceSchema, async (source) => {
    const path = await choose({
      title: source === 'zip' ? 'Choose the zip file of a plugin' : 'Choose the folder of a plugin',
      buttonLabel: 'Import',
      defaultPath: app.getPath('downloads'),
      ...(source === 'zip'
        ? { filters: [{ name: 'Plugin', extensions: ['zip'] }], properties: ['openFile'] }
        : { properties: ['openDirectory'] }),
    });
    const result: ImportResult = path ? await plugins.importFrom(path) : { state: 'cancelled' };
    return { result, report: plugins.report };
  });
  handle(CHANNELS.setStartingPlugin, pluginIdSchema.nullable(), (id) => plugins.setStarting(id));
  handle(CHANNELS.loadPluginData, pluginIdSchema, (id) => plugins.loadData(id));
  handle(CHANNELS.savePluginData, pluginDataSchema, ({ id, json }) => plugins.saveData(id, json));
  handle(CHANNELS.openPluginsFolder, z.undefined(), async () => {
    await mkdir(plugins.folder, { recursive: true });
    await shell.openPath(plugins.folder);
  });
  handle(CHANNELS.openDevTools, z.undefined(), () => {
    if (plugins.report.isAllowed) BrowserWindow.getAllWindows()[0]?.webContents.openDevTools({ mode: 'detach' });
  });
  handle(CHANNELS.openExternal, externalUrlSchema, (url) => shell.openExternal(url));

  ipcMain.on(CHANNELS.driveHaptics, (event, input: unknown) => {
    if (!isTrustedSender(event.senderFrame, appOrigin)) return;
    const level = hapticLevelSchema.safeParse(input);
    // Anything that is not understood lets the devices rest.
    haptics.manager.drive(level.success ? level.data : null);
  });
  // Stopping is always allowed, whoever asks for it.
  ipcMain.on(CHANNELS.stopHaptics, () => haptics.manager.stop('button'));

  ipcMain.on(CHANNELS.publishLyrics, (event, input: unknown) => {
    if (!isTrustedSender(event.senderFrame, appOrigin)) return;
    const lyrics = currentLyricsSchema.safeParse(input);
    currentLyrics
      .write(lyrics.success ? lyrics.data : null)
      .catch((error: unknown) => console.warn('The current lyrics could not be saved:', error));
  });

  ipcMain.on(CHANNELS.publishPlayback, (event, input: unknown) => {
    if (!isTrustedSender(event.senderFrame, appOrigin)) return;
    const snapshot = playbackSnapshotSchema.safeParse(input);
    if (snapshot.success) presence.publish(snapshot.data);
    else console.warn('Ignored a malformed playback update:', z.prettifyError(snapshot.error));
  });
}

async function choose(options: Electron.OpenDialogOptions): Promise<string | undefined> {
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0];
  const { filePaths } = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options));
  return filePaths[0];
}
