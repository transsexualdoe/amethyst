/** What is playing right now, as sent from the page to the Discord manager. */
export interface PlaybackSnapshot {
  title: string;
  artist: string;
  album: string;
  artworkUrl?: string;
  trackUrl?: string;
  /** 0 for radio streams, which have no end. */
  durationMs: number;
  positionMs: number;
  isPlaying: boolean;
  /** `Date.now()` when `positionMs` was read. */
  capturedAt: number;
}

export type PresenceStatus =
  | { state: 'off' }
  | { state: 'needs-id' }
  | { state: 'connecting' }
  | { state: 'connected'; user?: string }
  /** Discord is closed or not installed; the app keeps looking for it. */
  | { state: 'waiting' }
  /** Discord answered, but refused; retrying would not help. */
  | { state: 'rejected'; reason: string };
