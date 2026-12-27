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

/**
 * Decides when a song counts as played: after half of it, or four minutes,
 * has really been heard. Skipping ahead does not count as hearing it.
 */
export class ListenTracker {
  #key: string | null = null;
  #heardSeconds = 0;
  #isCounted = false;
  #last: ListenReading | null = null;

  /** Takes a reading, and returns true at the moment the song counts as played. */
  sample(reading: ListenReading): boolean {
    const last = this.#last;
    this.#last = reading;

    const jumpedToStart = last !== null && reading.seconds < START_SECONDS && last.seconds > reading.seconds;
    if (reading.key !== this.#key || jumpedToStart) {
      this.#key = reading.key;
      this.#heardSeconds = 0;
      this.#isCounted = false;
      return false;
    }

    if (last && last.isPlaying && reading.isPlaying) {
      const moved = reading.seconds - last.seconds;
      const passed = (reading.now - last.now) / 1_000;
      if (moved > 0 && Math.abs(moved - passed) <= TOLERANCE_SECONDS) this.#heardSeconds += moved;
    }

    const required = Math.min(reading.durationMs / 2_000, MAX_REQUIRED_SECONDS);
    if (this.#isCounted || required === 0 || this.#heardSeconds < required) return false;
    this.#isCounted = true;
    return true;
  }
}
