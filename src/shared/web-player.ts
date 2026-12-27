import type { Track } from './track';

export const WEB_PLAYER_URL = 'https://music.apple.com/';
/** Cookies and sign-in of Apple's page, kept apart from the app's own. */
export const WEB_PLAYER_PARTITION = 'persist:apple-music';

/** What Apple's own page is playing, after checking what it said. */
export interface WebPlayerState {
  status: 'playing' | 'paused' | 'loading';
  /** `null` while no song is chosen. */
  track: Track | null;
  isPreview: boolean;
  seconds: number;
  /** 0 for live radio. */
  durationMs: number;
  /** From 0 to 1, and 0 when muted. */
  volume: number;
  shuffle: boolean;
  repeat: 'off' | 'one' | 'all';
  /** `Date.now()` when `seconds` was read. */
  capturedAt: number;
}

export type WebPlayerCommand =
  | { type: 'play' | 'pause' | 'next' | 'previous' }
  | { type: 'seek'; seconds: number }
  | { type: 'volume'; level: number }
  | { type: 'shuffle'; isOn: boolean }
  | { type: 'repeat'; mode: WebPlayerState['repeat'] };
