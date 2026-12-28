import type { AmethystBridge, Bootstrap } from '@shared/bridge';
import type { FilesReport } from '@shared/files';
import { DEFAULT_HAPTICS } from '@shared/haptics';
import type { PluginsReport } from '@shared/plugins';
import type { PublicSettings } from '@shared/settings';
import { DetailsFinder } from '../main/files/details-finder';
import { ItunesSearch } from '../main/files/itunes';
import { MusicBrainz } from '../main/files/musicbrainz';
import { MusicFiles } from '../main/files/music-files';
import { readSong } from '../main/files/read-song';
import { SoundCloud } from '../main/files/soundcloud';
import { externalUrlSchema } from '../main/schemas';
import { openLocalPlaylists, PlayCounts } from '../main/storage/library-files';
import { countListen, Listening } from '../main/storage/listening';
import { SettingsStore } from '../main/storage/settings-store';
import type { FolderOnPhone } from './folder-picker';
import type { Host } from './host';
import { fetchThrough } from './native-fetch';
import { join } from './node/path';

interface AppInfo {
  version: string;
  /** The app's own folder, which no other app can see. */
  data: string;
  /** Two letters, or nothing. */
  country: string;
}

export interface AndroidApp {
  bridge: AmethystBridge;
  /** Where the song behind an address is. */
  songAt(address: string): string | undefined;
  /** Tells a file that is gone from one that cannot be played. */
  songExists(address: string): Promise<boolean>;
  /** The file that holds the cover of a song, either inside the song or as a picture; `null` if there is none. */
  coverOf(id: string): { path: string; isInside: boolean } | null;
  /** Waits until everything is saved. */
  settled(): Promise<void>;
}

interface AndroidAppOptions {
  /** Lets the listener choose from the folders with music; `null` when Amethyst may not see any. */
  pickFolders: (folders: FolderOnPhone[] | null) => Promise<string[]>;
}

const NO_PLUGINS: PluginsReport = { isAllowed: false, isSafeMode: false, plugins: [], unreadable: [], blamed: null };
/** Nothing in the app leads to these on a phone. */
const notHere = () => Promise.reject(new Error('This does not exist on Android.'));
const nothing = () => undefined;
const never = () => nothing;

/** Does in the page what the main process does on a PC, with the same code. */
export async function startAndroidApp(host: Host, { pickFolders }: AndroidAppOptions): Promise<AndroidApp> {
  const { version, data, country } = await host.call<AppInfo>('app.info');
  const listeners = new Set<(report: FilesReport) => void>();

  const [settings, playCounts, listening, files] = await Promise.all([
    SettingsStore.open({
      path: join(data, 'settings.json'),
      environment: {},
      cipher: { isAvailable: () => false, encrypt: noSecrets, decrypt: noSecrets },
    }),
    PlayCounts.open(join(data, 'plays.json')),
    Listening.open(join(data, 'listening.json')),
    MusicFiles.open(join(data, 'files.json'), {
      onChange: (report) => {
        for (const listener of listeners) listener(report);
        if (report.scan === null) details.wake();
      },
      read: readSong,
    }),
  ]);
  const playlists = openLocalPlaylists(join(data, 'playlists.json'));

  const fetch = fetchThrough(host);
  const itunes = new ItunesSearch({ fetch, country });
  const soundCloud = new SoundCloud({ fetch });
  const musicBrainz = new MusicBrainz({ fetch, version });
  const details = new DetailsFinder({
    files,
    search: (term) => itunes.search(term),
    findUpload: (id) => soundCloud.find(id),
    findCover: (track) => musicBrainz.findCover(track),
  });
  details.configure({ enabled: settings.public.files.lookUp });

  const bridge: AmethystBridge = {
    bootstrap: async (): Promise<Bootstrap> => ({
      appVersion: version,
      platform: 'android',
      settings: onPhone(settings.public),
      developerToken: null,
      presence: { state: 'off' },
      isDiscordRunning: false,
      phone: { state: 'off' },
      drm: { state: 'unavailable', reason: 'Apple Music does not play on Android yet.' },
      playlists: await playlists.read(),
      playCounts: playCounts.all(),
      listening: listening.all(),
      haptics: { connection: 'off', devices: [], stopped: null, hasShortcut: false },
      tempos: {},
      files: files.report,
      plugins: NO_PLUGINS,
    }),
    updateSettings: async (patch) => {
      await settings.update(patch);
      details.configure({ enabled: settings.public.files.lookUp });
      return onPhone(settings.public);
    },
    savePlaylists: (next) => playlists.write(next),
    countPlay: (key) => countListen({ playCounts, listening }, key, 'played'),
    countSkip: async (key) => void (await countListen({ playCounts, listening }, key, 'skipped')),

    chooseMusicFolder: async () => {
      const folders = await host.call<FolderOnPhone[] | null>('music.folders');
      const known = new Set(files.report.folders.map(({ path }) => path));
      const chosen = await pickFolders(folders?.filter(({ path }) => !known.has(path)) ?? null);
      // Reading a big folder takes a while, and reports on itself.
      for (const path of chosen) void files.addFolder(path);
      return chosen.length > 0;
    },
    addDefaultMusicFolder: async () => {
      const folders = await host.call<FolderOnPhone[] | null>('music.folders');
      const music = folders?.find(({ name }) => name === 'Music');
      if (!music) return false;
      void files.addFolder(music.path);
      return true;
    },
    removeMusicFolder: (path) => files.removeFolder(path),
    rescanMusic: () => files.scan(),
    lookUpDetails: async (id, lookup) => files.setLookup(id, lookup),
    onFilesChanged: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    openExternal: async (url) => host.call('app.open', { url: externalUrlSchema.parse(url) }),

    saveDeveloperToken: notHere,
    publishPlayback: nothing,
    publishLyrics: nothing,
    onPhoneStatus: never,
    removePhone: notHere,
    newPhoneCode: notHere,
    onHeardOnPhone: never,
    reconnectPresence: notHere,
    onPresenceStatus: never,
    driveHaptics: nothing,
    stopHaptics: nothing,
    resumeHaptics: notHere,
    reconnectHaptics: notHere,
    scanForDevices: notHere,
    onHapticsStatus: never,
    saveTempo: notHere,
    chooseLibraryFile: notHere,
    forgetLibraryFile: notHere,
    controlWebPlayer: async () => undefined,
    onWebPlayerState: never,
    allowPlugins: notHere,
    turnPlugin: notHere,
    importPlugin: notHere,
    removePlugin: notHere,
    rescanPlugins: async () => NO_PLUGINS,
    setStartingPlugin: async () => undefined,
    loadPluginData: notHere,
    savePluginData: notHere,
    openPluginsFolder: notHere,
    openDevTools: notHere,
    onHistoryCommand: never,
  };

  const songAt = (address: string) => files.find(address.split('/').at(-1)!)?.path;
  return {
    bridge,
    songAt,
    songExists: async (address) => {
      const path = songAt(address);
      if (!path) return false;
      return host.call('fs.stat', { path }).then(
        () => true,
        () => false,
      );
    },
    coverOf: (id) => {
      const { path, cover } = files.find(id) ?? {};
      if (!path || !cover) return null;
      return cover === 'inside' ? { path, isInside: true } : { path: cover, isInside: false };
    },
    settled: async () => {
      await Promise.all([
        settings.settled(),
        playCounts.settled(),
        listening.settled(),
        playlists.settled(),
        files.settled(),
      ]);
    },
  };
}

/** What a phone cannot do counts as turned off, whatever was saved. */
function onPhone(settings: PublicSettings): PublicSettings {
  return {
    ...settings,
    webPlayer: { enabled: false },
    discord: { ...settings.discord, enabled: false, isDecided: true },
    haptics: DEFAULT_HAPTICS,
  };
}

function noSecrets(): never {
  throw new Error('There is no developer token on Android.');
}
