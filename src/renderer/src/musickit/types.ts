/**
 * The parts of MusicKit JS v3 this app uses. Apple publishes no types for it,
 * so these follow its documentation and its behaviour in this app.
 */

export interface MusicKitGlobal {
  version: string;
  configure(options: MusicKitConfiguration): Promise<MusicKitInstance>;
  MediaItem: new (resource: MediaItemResource) => MediaItem;
}

export interface MusicKitConfiguration {
  developerToken: string;
  app: { name: string; build: string };
  /** Errors are shown by this app instead of Apple's own dialog. */
  suppressErrorDialog?: boolean;
  features?: string[];
}

export interface MediaItemResource {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
}

export interface MediaItem {
  readonly id: string;
  readonly type: string;
  readonly attributes: Record<string, unknown>;
  /** See `PLAYBACK_TYPE`. */
  readonly playbackType?: number;
}

export interface MusicKitQueue {
  readonly items: MediaItem[];
  position: number;
  /** Like `Array.splice`. It never moves `position`. */
  splice(start: number, deleteCount: number, items?: MediaItem[]): MediaItem[];
}

export interface ApiResponse {
  data: unknown;
}

export interface MusicKitInstance {
  readonly isAuthorized: boolean;
  readonly storefrontId: string;
  readonly queue: MusicKitQueue;
  readonly nowPlayingItem?: MediaItem | undefined;
  /** See `PLAYBACK_STATE`. */
  readonly playbackState: number;
  /** Seconds; exact because `player-accurate-timing` is on. */
  readonly currentPlaybackTime: number;
  readonly currentPlaybackDuration: number;
  volume: number;
  repeatMode: number;
  continuous: boolean;
  readonly api: {
    music(
      path: string,
      parameters?: Record<string, unknown>,
      options?: { fetchOptions?: { method?: string; body?: string; headers?: Record<string, string> } },
    ): Promise<ApiResponse>;
  };

  authorize(): Promise<string | undefined>;
  unauthorize(): Promise<void>;
  me(): Promise<{ subscription?: { active?: boolean } } | undefined>;

  setQueue(options: { items: MediaItemResource[]; startPlaying?: boolean }): Promise<unknown>;
  setStationQueue(options: { song: string; startPlaying?: boolean }): Promise<unknown>;
  changeToMediaAtIndex(index: number): Promise<unknown>;
  play(): Promise<unknown>;
  pause(): Promise<unknown>;
  stop(): Promise<unknown>;
  skipToNextItem(): Promise<unknown>;
  skipToPreviousItem(): Promise<unknown>;
  seekToTime(seconds: number): Promise<unknown>;

  addEventListener(name: string, listener: (event: unknown) => void): void;
  removeEventListener(name: string, listener: (event: unknown) => void): void;
}

/** The part of MusicKit that plays songs. Files on this PC are played by something that fits it too. */
export type MusicKitPlayer = Omit<MusicKitInstance, 'storefrontId' | 'api' | 'authorize' | 'unauthorize' | 'me'>;
export type MusicKitItems = Pick<MusicKitGlobal, 'MediaItem'>;

export const PLAYBACK_STATE = {
  none: 0,
  loading: 1,
  playing: 2,
  paused: 3,
  stopped: 4,
  ended: 5,
  seeking: 6,
  waiting: 8,
  stalled: 9,
  completed: 10,
} as const;

export const PLAYBACK_TYPE = { none: 0, preview: 1, unencryptedFull: 2, encryptedFull: 3 } as const;

export const REPEAT_MODE = { off: 0, one: 1, all: 2 } as const;
export type RepeatMode = keyof typeof REPEAT_MODE;

declare global {
  interface Window {
    MusicKit?: MusicKitGlobal;
  }
}
