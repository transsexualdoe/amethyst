import { musicError } from '@/musickit/errors';
import {
  type MediaItem,
  type MediaItemResource,
  type MusicKitItems,
  type MusicKitPlayer,
  type MusicKitQueue,
  PLAYBACK_STATE,
  PLAYBACK_TYPE,
  REPEAT_MODE,
} from '@/musickit/types';

const S = PLAYBACK_STATE;
/** What the element does between loading and the end of a song, all of which is read back from it. */
const AUDIO_EVENTS = ['play', 'playing', 'pause', 'waiting', 'seeking', 'seeked', 'canplay'];
const HAS_FUTURE_DATA = 3;

class FileItem implements MediaItem {
  readonly id: string;
  readonly type: string;
  readonly attributes: Record<string, unknown>;
  readonly playbackType = PLAYBACK_TYPE.unencryptedFull;

  constructor({ id, type, attributes }: MediaItemResource) {
    this.id = id;
    this.type = type;
    this.attributes = attributes;
  }

  get address(): string {
    const { file } = (this.attributes['playParams'] ?? {}) as { file?: unknown };
    return typeof file === 'string' ? file : '';
  }
}

export const fileMusicKit: MusicKitItems = { MediaItem: FileItem };

class FileQueue implements MusicKitQueue {
  items: MediaItem[] = [];
  #position = -1;
  readonly #emit: (name: string) => void;

  constructor(emit: (name: string) => void) {
    this.#emit = emit;
  }

  get position(): number {
    return this.#position;
  }

  set position(position: number) {
    this.#position = position;
    this.#emit('queuePositionDidChange');
  }

  splice(start: number, deleteCount: number, items: MediaItem[] = []): MediaItem[] {
    const next = [...this.items];
    const removed = next.splice(start, deleteCount, ...items);
    this.items = next;
    this.#emit('queueItemsDidChange');
    return removed;
  }
}

/** The part of an `<audio>` element that is used. On a phone, a player of Android's takes its place. */
export type AudioPart = Pick<
  HTMLAudioElement,
  | 'src'
  | 'preload'
  | 'volume'
  | 'currentTime'
  | 'duration'
  | 'paused'
  | 'ended'
  | 'seeking'
  | 'readyState'
  | 'play'
  | 'pause'
  | 'load'
  | 'removeAttribute'
> & { addEventListener(name: string, listener: () => void): void };

interface FileMusicOptions {
  /** Asks whether the file behind an address is still there. */
  exists?: (address: string) => Promise<boolean>;
}

/**
 * Plays files on this PC, in the shape of MusicKit's player. That way one
 * `PlayerController` looks after the queue, shuffle and repeat of both.
 */
export class FileMusic implements MusicKitPlayer {
  /** Files need no account. */
  readonly isAuthorized = true;
  readonly queue: FileQueue;
  nowPlayingItem: MediaItem | undefined;
  playbackState: number = S.none;
  repeatMode: number = REPEAT_MODE.off;
  continuous = true;

  readonly #audio: AudioPart;
  readonly #exists: (address: string) => Promise<boolean>;
  readonly #listeners = new Map<string, Set<(event: unknown) => void>>();
  /** Goes up with every song that is started or stopped, so that late answers can be told apart. */
  #starts = 0;
  #isStarting = false;

  constructor(audio: AudioPart, { exists = isThere }: FileMusicOptions = {}) {
    this.#audio = audio;
    this.#exists = exists;
    this.queue = new FileQueue((name) => this.#emit(name));
    audio.preload = 'auto';
    for (const name of AUDIO_EVENTS) audio.addEventListener(name, () => this.#readState());
    audio.addEventListener('durationchange', () => this.#emit('playbackDurationDidChange'));
    audio.addEventListener('ended', () => void this.#onEnded());
    audio.addEventListener('error', () => void this.#onBroken());
  }

  get currentPlaybackTime(): number {
    return this.#audio.currentTime;
  }

  get currentPlaybackDuration(): number {
    const { duration } = this.#audio;
    if (Number.isFinite(duration)) return duration;
    return Number(this.nowPlayingItem?.attributes['durationInMillis'] ?? 0) / 1_000;
  }

  get volume(): number {
    return this.#audio.volume;
  }

  set volume(volume: number) {
    this.#audio.volume = volume;
  }

  addEventListener(name: string, listener: (event: unknown) => void): void {
    const listeners = this.#listeners.get(name) ?? new Set();
    this.#listeners.set(name, listeners.add(listener));
  }

  removeEventListener(name: string, listener: (event: unknown) => void): void {
    this.#listeners.get(name)?.delete(listener);
  }

  async setQueue({ items, startPlaying }: { items: MediaItemResource[]; startPlaying?: boolean }): Promise<void> {
    this.#halt(S.stopped);
    this.queue.splice(0, this.queue.items.length, items.map((item) => new FileItem(item)));
    this.queue.position = -1;
    if (startPlaying) await this.changeToMediaAtIndex(0);
  }

  /** Stations come from Apple only. */
  setStationQueue(): Promise<never> {
    return Promise.reject(musicError('refused'));
  }

  async changeToMediaAtIndex(index: number): Promise<void> {
    const item = this.queue.items[index];
    if (!item) return this.#halt(S.stopped);
    this.queue.position = index;
    await this.#start(item);
  }

  async play(): Promise<void> {
    if (this.nowPlayingItem) await ignoringAborts(this.#audio.play());
    else await this.changeToMediaAtIndex(Math.max(this.queue.position, 0));
  }

  async pause(): Promise<void> {
    this.#audio.pause();
  }

  async stop(): Promise<void> {
    this.#halt(S.stopped);
  }

  skipToNextItem(): Promise<void> {
    return this.changeToMediaAtIndex(this.queue.position + 1);
  }

  skipToPreviousItem(): Promise<void> {
    return this.changeToMediaAtIndex(Math.max(this.queue.position - 1, 0));
  }

  async seekToTime(seconds: number): Promise<void> {
    this.#audio.currentTime = seconds;
  }

  async #start(item: MediaItem): Promise<void> {
    const start = (this.#starts += 1);
    const { address } = item as FileItem;
    this.#isStarting = true;
    this.#audio.src = address;
    this.#setNowPlaying(item);
    this.#setState(S.loading);
    try {
      await ignoringAborts(this.#audio.play());
    } catch {
      const error = await this.#explain(address);
      if (start !== this.#starts) return;
      this.#halt(S.stopped);
      throw error;
    } finally {
      if (start === this.#starts) this.#isStarting = false;
    }
  }

  async #onEnded(): Promise<void> {
    const { items, position } = this.queue;
    const isLast = position + 1 >= items.length;
    if (this.repeatMode !== REPEAT_MODE.one && isLast && this.repeatMode !== REPEAT_MODE.all) {
      this.#halt(S.completed);
      return;
    }
    const next = this.repeatMode === REPEAT_MODE.one ? position : isLast ? 0 : position + 1;
    try {
      await this.changeToMediaAtIndex(next);
    } catch (error) {
      // Nobody waits for an answer here.
      this.#emit('mediaPlaybackError', error);
    }
  }

  /** A song that was already playing cannot be read any further. */
  async #onBroken(): Promise<void> {
    if (this.#isStarting || !this.nowPlayingItem) return;
    const start = this.#starts;
    const error = await this.#explain((this.nowPlayingItem as FileItem).address);
    if (start !== this.#starts) return;
    this.#halt(S.stopped);
    this.#emit('mediaPlaybackError', error);
  }

  async #explain(address: string) {
    return musicError((await this.#exists(address)) ? 'file-unsupported' : 'file-missing');
  }

  #halt(state: number): void {
    this.#starts += 1;
    this.#isStarting = false;
    this.#setNowPlaying(undefined);
    if (this.#audio.src) {
      this.#audio.pause();
      this.#audio.removeAttribute('src');
      this.#audio.load();
    }
    this.#setState(state);
  }

  #readState(): void {
    const { paused, ended, seeking, readyState } = this.#audio;
    if (!this.nowPlayingItem || ended) return;
    if (paused) this.#setState(S.paused);
    else if (seeking) this.#setState(S.seeking);
    else this.#setState(readyState >= HAS_FUTURE_DATA ? S.playing : S.loading);
  }

  #setNowPlaying(item: MediaItem | undefined): void {
    this.nowPlayingItem = item;
    this.#emit('nowPlayingItemDidChange');
  }

  #setState(state: number): void {
    if (state === this.playbackState) return;
    this.playbackState = state;
    this.#emit('playbackStateDidChange');
  }

  #emit(name: string, event?: unknown): void {
    for (const listener of this.#listeners.get(name) ?? []) listener(event);
  }
}

/** Pausing, or choosing another song, ends the wait for one that is still loading. That is no failure. */
async function ignoringAborts(playing: Promise<void>): Promise<void> {
  try {
    await playing;
  } catch (error) {
    if ((error as DOMException).name !== 'AbortError') throw error;
  }
}

async function isThere(address: string): Promise<boolean> {
  try {
    return (await fetch(address, { method: 'HEAD' })).ok;
  } catch {
    return false;
  }
}
