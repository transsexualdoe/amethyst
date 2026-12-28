import type { CurrentLyrics } from './current-lyrics';
import type { FilesReport, LibraryChoice, Lookup } from './files';
import type { HapticsReport, Tempo } from './haptics';
import type { HeardOnPhone, ListeningHistory } from './listening';
import type { LocalPlaylist } from './local-playlists';
import type { PhoneReport } from './phone';
import type { ImportResult, PluginSource, PluginsReport } from './plugins';
import type { PlaybackSnapshot, PresenceStatus } from './presence';
import type { PublicSettings, SettingsPatch } from './settings';
import type { WebPlayerCommand, WebPlayerState } from './web-player';

/** Every message that can cross between the page and the main process. */
export const CHANNELS = {
  bootstrap: 'app:bootstrap',
  updateSettings: 'settings:update',
  saveDeveloperToken: 'settings:save-developer-token',
  publishPlayback: 'presence:publish',
  publishLyrics: 'lyrics:publish',
  reconnectPresence: 'presence:reconnect',
  presenceStatus: 'presence:status',
  phoneStatus: 'phone:status',
  removePhone: 'phone:remove',
  newPhoneCode: 'phone:new-code',
  savePlaylists: 'playlists:save',
  countPlay: 'plays:count',
  countSkip: 'plays:count-skip',
  heardOnPhone: 'plays:heard-on-phone',
  driveHaptics: 'haptics:drive',
  stopHaptics: 'haptics:stop',
  resumeHaptics: 'haptics:resume',
  reconnectHaptics: 'haptics:reconnect',
  scanForDevices: 'haptics:scan',
  hapticsStatus: 'haptics:status',
  saveTempo: 'haptics:save-tempo',
  chooseMusicFolder: 'files:choose-folder',
  addDefaultMusicFolder: 'files:add-default-folder',
  removeMusicFolder: 'files:remove-folder',
  rescanMusic: 'files:rescan',
  lookUpDetails: 'files:look-up-details',
  chooseLibraryFile: 'files:choose-library',
  forgetLibraryFile: 'files:forget-library',
  filesChanged: 'files:changed',
  controlWebPlayer: 'web-player:control',
  webPlayerState: 'web-player:state',
  allowPlugins: 'plugins:allow',
  turnPlugin: 'plugins:turn',
  importPlugin: 'plugins:import',
  removePlugin: 'plugins:remove',
  rescanPlugins: 'plugins:rescan',
  setStartingPlugin: 'plugins:set-starting',
  loadPluginData: 'plugins:load-data',
  savePluginData: 'plugins:save-data',
  openPluginsFolder: 'plugins:open-folder',
  openDevTools: 'plugins:open-dev-tools',
  openExternal: 'shell:open-external',
  historyCommand: 'window:history-command',
} as const;

/** Whether this copy of the app can decrypt full-length songs. */
export type DrmStatus = { state: 'ready'; version: string } | { state: 'unavailable'; reason: string };

/** Everything the page needs before it draws anything. */
export interface Bootstrap {
  appVersion: string;
  platform: 'win32' | 'darwin' | 'linux' | 'android';
  settings: PublicSettings;
  /** MusicKit runs in the page, so the page has to hold the token. */
  developerToken: string | null;
  presence: PresenceStatus;
  /** Without Discord there is no point in asking about it. */
  isDiscordRunning: boolean;
  phone: PhoneReport;
  drm: DrmStatus;
  playlists: LocalPlaylist[];
  playCounts: Record<string, number>;
  /** When songs were played and how often they were skipped. */
  listening: ListeningHistory;
  haptics: HapticsReport;
  tempos: Record<string, Tempo>;
  files: FilesReport;
  plugins: PluginsReport;
}

export interface TokenResult {
  settings: PublicSettings;
  developerToken: string | null;
}

export type HistoryDirection = 'back' | 'forward';
export type Unsubscribe = () => void;

/** The API the preload script exposes to the page as `window.amethyst`. */
export interface AmethystBridge {
  bootstrap(): Promise<Bootstrap>;
  updateSettings(patch: SettingsPatch): Promise<PublicSettings>;
  /** Stores the token encrypted. Pass `null` to forget it. */
  saveDeveloperToken(token: string | null): Promise<TokenResult>;
  /** Sends what is playing to Discord; `null` when nothing is. */
  publishPlayback(snapshot: PlaybackSnapshot | null): void;
  /** Saves the lyrics of the current song for other programs on this PC; `null` when there are none. */
  publishLyrics(lyrics: CurrentLyrics | null): void;
  reconnectPresence(): Promise<void>;
  onPresenceStatus(listener: (status: PresenceStatus) => void): Unsubscribe;
  onPhoneStatus(listener: (report: PhoneReport) => void): Unsubscribe;
  removePhone(id: string): Promise<void>;
  newPhoneCode(): Promise<void>;
  savePlaylists(playlists: LocalPlaylist[]): Promise<void>;
  /** Adds one play and returns the new total. */
  countPlay(key: string): Promise<number>;
  /** Remembers that the listener moved on within the first seconds. */
  countSkip(key: string): Promise<void>;
  /** Songs that a phone played or skipped. They are already counted. */
  onHeardOnPhone(listener: (heard: HeardOnPhone) => void): Unsubscribe;
  /**
   * Sets how strongly the devices run, from 0 to 1 and before the user's limit.
   * They stop unless this is repeated several times a second, or with `null`.
   */
  driveHaptics(level: number | null): void;
  /** Stops all devices until `resumeHaptics` is called. */
  stopHaptics(): void;
  resumeHaptics(): Promise<void>;
  reconnectHaptics(): Promise<void>;
  scanForDevices(): Promise<void>;
  onHapticsStatus(listener: (report: HapticsReport) => void): Unsubscribe;
  /** Saves the tempo of a song, or forgets it with `null`. */
  saveTempo(key: string, tempo: Tempo | null): Promise<void>;
  /** Asks the listener for a folder with music, and says whether one was chosen. */
  chooseMusicFolder(): Promise<boolean>;
  /** Adds the Music folder of Windows, and says whether there is one. */
  addDefaultMusicFolder(): Promise<boolean>;
  /** Forgets a folder. The files in it are not touched. */
  removeMusicFolder(path: string): Promise<void>;
  rescanMusic(): Promise<void>;
  /** Looks for the missing details of a file once more, or takes wrong ones away. */
  lookUpDetails(id: string, lookup: Lookup): Promise<void>;
  /** Asks for a library exported from iTunes, and takes the dates and details of songs from it. */
  chooseLibraryFile(): Promise<LibraryChoice>;
  forgetLibraryFile(): Promise<void>;
  onFilesChanged(listener: (report: FilesReport) => void): Unsubscribe;
  controlWebPlayer(command: WebPlayerCommand): Promise<void>;
  /** Says several times a second what Apple's web player does; `null` when it is closed or does not answer. */
  onWebPlayerState(listener: (state: WebPlayerState | null) => void): Unsubscribe;
  /** Lets plugins run at all. */
  allowPlugins(isAllowed: boolean): Promise<PluginsReport>;
  turnPlugin(id: string, isOn: boolean): Promise<PluginsReport>;
  /** Asks for a folder or zip with a plugin, and copies it. */
  importPlugin(source: PluginSource): Promise<{ result: ImportResult; report: PluginsReport }>;
  /** Moves a plugin to the recycle bin, with its data. */
  removePlugin(id: string): Promise<PluginsReport>;
  rescanPlugins(): Promise<PluginsReport>;
  /** Notes which plugin is being started. If the page hangs on it, it is switched off at the next start. */
  setStartingPlugin(id: string | null): Promise<void>;
  loadPluginData(id: string): Promise<string | null>;
  savePluginData(id: string, json: string): Promise<void>;
  openPluginsFolder(): Promise<void>;
  /** Only answers while plugins are allowed. */
  openDevTools(): Promise<void>;
  openExternal(url: string): Promise<void>;
  /** Back and forward buttons on a mouse or keyboard. */
  onHistoryCommand(listener: (direction: HistoryDirection) => void): Unsubscribe;
}
