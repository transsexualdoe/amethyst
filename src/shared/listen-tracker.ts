export interface ListenReading {
  /** Identifies the queue entry, so the same song queued twice counts twice. */
  key: string;
  seconds: number;
  /** 0 for live radio, which never counts. */
  durationMs: number;
  isPlaying: boolean;
  now: number;
}

const MAX_REQUIRED_SECONDS = 240;
/** Readings are not perfectly regular; a bigger difference means a jump. */
const TOLERANCE_SECONDS = 2;
const START_SECONDS = 2;
/** Whoever listened for longer did not skip the song. */
const SKIP_SECONDS = 30;

/** `skipped` is about the song before the one that was just read. */
export type ListenEvent = 'played' | 'skipped';

/**
 * Decides when a song counts as played: after half of it, or four minutes,
 * has really been heard. Skipping ahead does not count as hearing it. Also
 * notices when the listener moves on to another song within the first seconds.
 */
export class ListenTracker {
  #key: string | null = null;
  #heardSeconds = 0;
  #isCounted = false;
  #hasPlayed = false;
  #last: ListenReading | null = null;

  /** Takes a reading, and says so at the moment a song counts as played or skipped. */
  sample(reading: ListenReading): ListenEvent | null {
    const last = this.#last;
    this.#last = reading;

    const jumpedToStart = last !== null && reading.seconds < START_SECONDS && last.seconds > reading.seconds;
    if (reading.key !== this.#key || jumpedToStart) {
      const isSkip = reading.key !== this.#key && this.#wasCutShort(last);
      this.#key = reading.key;
      this.#heardSeconds = 0;
      this.#isCounted = false;
      this.#hasPlayed = reading.isPlaying;
      return isSkip ? 'skipped' : null;
    }
    this.#hasPlayed ||= reading.isPlaying;

    if (last && last.isPlaying && reading.isPlaying) {
      const moved = reading.seconds - last.seconds;
      const passed = (reading.now - last.now) / 1_000;
      if (moved > 0 && Math.abs(moved - passed) <= TOLERANCE_SECONDS) this.#heardSeconds += moved;
    }

    const required = Math.min(reading.durationMs / 2_000, MAX_REQUIRED_SECONDS);
    if (this.#isCounted || required === 0 || this.#heardSeconds < required) return null;
    this.#isCounted = true;
    return 'played';
  }

  /** Songs that never started, or were left near their end, were not skipped. */
  #wasCutShort(last: ListenReading | null): boolean {
    if (!last || this.#isCounted || !this.#hasPlayed || this.#heardSeconds >= SKIP_SECONDS) return false;
    return last.seconds < last.durationMs / 2_000;
  }
}
