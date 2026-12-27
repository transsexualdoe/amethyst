import { isSameTrack } from '@shared/track';
import type { WebPlayerCommand, WebPlayerState } from '@shared/web-player';
import type { PlayerSnapshot, QueueEntry } from '@/musickit/player';
import type { RepeatMode } from '@/musickit/types';
import type { PlaybackEngine } from './music-player';

/** “Previous” goes back to the start of a song that has played for longer than this. */
const RESTART_AFTER_SECONDS = 3;
/** How long the page may have nothing to play between two songs. */
const GAP_MS = 1_500;
/** Readings this soon after a command may still be from before it. */
const SETTLE_MS = 800;
const SAME_PLACE_SECONDS = 1.5;

/**
 * Apple's web player, as one more engine of this app. The main process reads
 * the page several times a second. Commands take effect here at once, and older
 * readings that contradict them are ignored for a moment.
 */
export class WebEngine implements PlaybackEngine {
  readonly #send: (command: WebPlayerCommand) => void;
  readonly #listeners = new Set<(snapshot: PlayerSnapshot) => void>();
  readonly #seekListeners = new Set<(seconds: number) => void>();
  #snapshot: PlayerSnapshot = {
    status: 'idle',
    mode: 'web',
    current: null,
    entries: [],
    position: -1,
    durationMs: 0,
    isPreview: false,
    shuffle: false,
    repeat: 'off',
    volume: 1,
    muted: false,
  };
  #keys = 0;
  #isOpen = false;
  #clock = { seconds: 0, at: 0 };
  #pausedUntil = 0;
  #movedUntil = 0;
  #volumeSetUntil = 0;
  #gapSince: number | null = null;

  constructor({ send }: { send: (command: WebPlayerCommand) => void }) {
    this.#send = send;
  }

  get snapshot(): PlayerSnapshot {
    return this.#snapshot;
  }

  subscribe(listener: (snapshot: PlayerSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  onSeek(listener: (seconds: number) => void): () => void {
    this.#seekListeners.add(listener);
    return () => this.#seekListeners.delete(listener);
  }

  /** Takes a new reading, or `null` when the page is closed or does not answer. */
  update(state: WebPlayerState | null): void {
    if (!state) {
      this.#isOpen = false;
      this.#clear();
      return;
    }
    this.#syncVolume(state);
    const { shuffle, repeat } = state;
    if (!state.track) {
      const isGap = this.#snapshot.current !== null && Date.now() - (this.#gapSince ??= Date.now()) < GAP_MS;
      if (isGap) this.#publish({ status: this.#snapshot.status === 'paused' ? 'paused' : 'loading', shuffle, repeat });
      else this.#clear();
      return;
    }

    this.#gapSince = null;
    const { track, isPreview, durationMs } = state;
    const known = this.#snapshot.current;
    const isSameSong = known?.track.id === track.id;
    // The page may learn more about a song while it plays, such as its cover.
    const renewed = isSameSong && (isSameTrack(known.track, track) ? known : { ...known, track });
    const current = renewed || this.#newEntry(state);
    const isStale = state.status !== 'paused' && Date.now() < this.#pausedUntil && isSameSong;
    this.#syncClock(state, isSameSong);
    this.#publish({ status: isStale ? 'paused' : state.status, current, isPreview, durationMs, shuffle, repeat });
  }

  currentTime(): number {
    const { status, current, durationMs } = this.#snapshot;
    if (!current || durationMs === 0) return 0;
    const passed = status === 'playing' ? (Date.now() - this.#clock.at) / 1_000 : 0;
    return Math.min(this.#clock.seconds + Math.max(passed, 0), durationMs / 1_000);
  }

  async toggle(): Promise<void> {
    const { status } = this.#snapshot;
    if (status === 'idle') return;
    if (status !== 'paused') return this.pause();
    this.#pausedUntil = 0;
    this.#send({ type: 'play' });
  }

  async pause(): Promise<void> {
    this.#send({ type: 'pause' });
    this.#pausedUntil = Date.now() + SETTLE_MS;
    if (this.#snapshot.status === 'idle') return;
    this.#clock = { seconds: this.currentTime(), at: Date.now() };
    this.#publish({ status: 'paused' });
  }

  /** The page keeps its place, so that its own play button goes on from there. */
  stop(): Promise<void> {
    return this.pause();
  }

  async next(): Promise<void> {
    if (this.#snapshot.current) this.#send({ type: 'next' });
  }

  async previous(): Promise<void> {
    if (this.currentTime() > RESTART_AFTER_SECONDS) return this.seek(0);
    if (this.#snapshot.current) this.#send({ type: 'previous' });
  }

  async seek(seconds: number): Promise<void> {
    const { current, durationMs } = this.#snapshot;
    if (!current || durationMs === 0) return;
    const target = Math.min(Math.max(seconds, 0), durationMs / 1_000);
    this.#send({ type: 'seek', seconds: target });
    this.#clock = { seconds: target, at: Date.now() };
    this.#movedUntil = Date.now() + SETTLE_MS;
    for (const listener of this.#seekListeners) listener(target);
  }

  setShuffle(isOn: boolean): void {
    if (this.#isOpen) this.#send({ type: 'shuffle', isOn });
  }

  setRepeat(mode: RepeatMode): void {
    if (this.#isOpen) this.#send({ type: 'repeat', mode });
  }

  setVolume(volume: number): void {
    this.#applyVolume(Math.min(Math.max(volume, 0), 1), false);
  }

  setMuted(muted: boolean): void {
    this.#applyVolume(this.#snapshot.volume, muted);
  }

  #applyVolume(volume: number, muted: boolean): void {
    if (volume === this.#snapshot.volume && muted === this.#snapshot.muted) return;
    this.#publish({ volume, muted });
    if (this.#isOpen) this.#sendVolume();
  }

  #sendVolume(): void {
    this.#volumeSetUntil = Date.now() + SETTLE_MS;
    this.#send({ type: 'volume', level: this.#loudness });
  }

  get #loudness(): number {
    return this.#snapshot.muted ? 0 : this.#snapshot.volume;
  }

  #syncVolume({ volume }: WebPlayerState): void {
    if (!this.#isOpen) {
      this.#isOpen = true;
      if (volume !== this.#loudness) this.#sendVolume();
      return;
    }
    // Pages may round what they are told.
    if (Date.now() < this.#volumeSetUntil || Math.abs(volume - this.#loudness) < 0.005) return;
    this.#publish(volume === 0 ? { muted: true } : { volume, muted: false });
  }

  #syncClock({ seconds, capturedAt }: WebPlayerState, isSameSong: boolean): void {
    const hasArrived = Math.abs(seconds - this.currentTime()) < SAME_PLACE_SECONDS;
    if (isSameSong && Date.now() < this.#movedUntil && !hasArrived) return;
    this.#clock = { seconds, at: capturedAt };
  }

  #newEntry({ track }: WebPlayerState): QueueEntry {
    this.#keys += 1;
    return { key: `web${this.#keys}`, track: track! };
  }

  #clear(): void {
    this.#gapSince = null;
    this.#publish({ status: 'idle', current: null, durationMs: 0, isPreview: false });
  }

  #publish(change: Partial<PlayerSnapshot>): void {
    const isNews = (Object.keys(change) as (keyof PlayerSnapshot)[]).some((key) => change[key] !== this.#snapshot[key]);
    if (!isNews) return;
    this.#snapshot = { ...this.#snapshot, ...change };
    for (const listener of this.#listeners) listener(this.#snapshot);
  }
}
