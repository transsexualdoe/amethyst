import type { FilesReport, LibraryChoice, Lookup } from './files';
import type { HapticsReport, Tempo } from './haptics';
import type { LocalPlaylist } from './local-playlists';
import type { PlaybackSnapshot, PresenceStatus } from './presence';
import type { PublicSettings, SettingsPatch } from './settings';
import type { WebPlayerCommand, WebPlayerState } from './web-player';

/** Every message that can cross between the page and the main process. */
export const CHANNELS = {
  bootstrap: 'app:bootstrap',
  updateSettings: 'settings:update',
  saveDeveloperToken: 'settings:save-developer-token',
  publishPlayback: 'presence:publish',
  reconnectPresence: 'presence:reconnect',
  presenceStatus: 'presence:status',
  savePlaylists: 'playlists:save',
  countPlay: 'plays:count',
  driveHaptics: 'haptics:drive',
  stopHaptics: 'haptics:stop',
  resumeHaptics: 'haptics:resume',
  reconnectHaptics: 'haptics:reconnect',
  scanForDevices: 'haptics:scan',
  hapticsStatus: 'haptics:status',
  saveTempo: 'haptics:save-tempo',
  chooseMusicFolder: 'files:choose-folder',
  removeMusicFolder: 'files:remove-folder',
  rescanMusic: 'files:rescan',
  lookUpDetails: 'files:look-up-details',
  chooseLibraryFile: 'files:choose-library',
  forgetLibraryFile: 'files:forget-library',
  filesChanged: 'files:changed',
  controlWebPlayer: 'web-player:control',
  webPlayerState: 'web-player:state',
  openExternal: 'shell:open-external',
  historyCommand: 'window:history-command',
} as const;

/** Whether this copy of the app can decrypt full-length songs. */
export type DrmStatus = { state: 'ready'; version: string } | { state: 'unavailable'; reason: string };

/** Everything the page needs before it draws anything. */
export interface Bootstrap {
  appVersion: string;
  platform: 'win32' | 'darwin' | 'linux';
  settings: PublicSettings;
  /** MusicKit runs in the page, so the page has to hold the token. */
  developerToken: string | null;
  presence: PresenceStatus;
  drm: DrmStatus;
  playlists: LocalPlaylist[];
  playCounts: Record<string, number>;
  haptics: HapticsReport;
  tempos: Record<string, Tempo>;
  files: FilesReport;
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
  reconnectPresence(): Promise<void>;
  onPresenceStatus(listener: (status: PresenceStatus) => void): Unsubscribe;
  savePlaylists(playlists: LocalPlaylist[]): Promise<void>;
  /** Adds one play and returns the new total. */
  countPlay(key: string): Promise<number>;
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
  openExternal(url: string): Promise<void>;
  /** Back and forward buttons on a mouse or keyboard. */
  onHistoryCommand(listener: (direction: HistoryDirection) => void): Unsubscribe;
}
