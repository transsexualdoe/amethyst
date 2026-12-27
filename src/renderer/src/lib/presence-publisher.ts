import type { PlaybackSnapshot } from '@shared/presence';
import { artworkUrl } from '@/musickit/mappers';
import type { PlayerSnapshot } from '@/musickit/player';

const ARTWORK_SIZE = 512;
/** Discord counts on by itself, so it only needs telling when it is this far off. */
const ALLOWED_DRIFT_MS = 3_000;
const ALLOWED_LENGTH_CHANGE_MS = 1_000;

/** Tells Discord about the music, but only when there is something new to say. */
export class PresencePublisher {
  readonly #send: (snapshot: PlaybackSnapshot | null) => void;
  #sent: { key: string; snapshot: PlaybackSnapshot } | null = null;

  constructor(send: (snapshot: PlaybackSnapshot | null) => void) {
    this.#send = send;
  }

  /** Call this on every change, and now and then in between. */
  update(player: PlayerSnapshot, seconds: number, now: number): void {
    const { current, status } = player;
    if (status === 'idle' || !current) {
      if (this.#sent) this.#send(null);
      this.#sent = null;
      return;
    }
    // Times would be wrong until the song has really started.
    if (status === 'loading') return;

    const { track } = current;
    const artwork = artworkUrl(track.artwork, ARTWORK_SIZE);
    // Discord fetches the picture itself, which it cannot do with the cover of a file on this PC.
    const isPublic = artwork?.startsWith('https://') === true;
    const snapshot: PlaybackSnapshot = {
      title: track.title,
      artist: track.artist,
      album: track.album,
      ...(isPublic && { artworkUrl: artwork }),
      ...(track.url && { trackUrl: track.url }),
      durationMs: player.durationMs,
      positionMs: Math.round(seconds * 1_000),
      isPlaying: status === 'playing',
      capturedAt: now,
    };
    if (this.#sent?.key === current.key && !isNews(this.#sent.snapshot, snapshot)) return;
    this.#sent = { key: current.key, snapshot };
    this.#send(snapshot);
  }
}

function isNews(before: PlaybackSnapshot, after: PlaybackSnapshot): boolean {
  if (before.isPlaying !== after.isPlaying) return true;
  // The details of a file may be found while it plays.
  if ((['title', 'artist', 'album', 'artworkUrl', 'trackUrl'] as const).some((key) => before[key] !== after[key])) return true;
  if (Math.abs(before.durationMs - after.durationMs) > ALLOWED_LENGTH_CHANGE_MS) return true;
  // Radio and paused songs show no times.
  if (!after.isPlaying || after.durationMs === 0) return false;
  const expected = before.positionMs + (after.capturedAt - before.capturedAt);
  return Math.abs(expected - after.positionMs) > ALLOWED_DRIFT_MS;
}
