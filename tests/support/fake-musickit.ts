import type {
  MediaItem,
  MediaItemResource,
  MusicKitGlobal,
  MusicKitInstance,
  MusicKitQueue,
} from '../../src/renderer/src/musickit/types';
import { PLAYBACK_STATE, REPEAT_MODE } from '../../src/renderer/src/musickit/types';

/**
 * An in-memory MusicKit for unit tests. The order of its events, and quirks
 * such as `nowPlayingItem` being briefly empty between songs, were copied from
 * a recording of the real library (v3.2646) playing generated tones.
 */
export class FakeMediaItem implements MediaItem {
  readonly id: string;
  readonly type: string;
  readonly attributes: Record<string, unknown>;
  playbackType = 0;

  constructor(resource: MediaItemResource) {
    this.id = resource.id;
    this.type = (resource.attributes['playParams'] as { kind?: string } | undefined)?.kind ?? resource.type;
    this.attributes = resource.attributes;
  }
}

class FakeQueue implements MusicKitQueue {
  items: MediaItem[] = [];
  splices = 0;
  #position = -1;
  readonly #emit: (name: string, event: unknown) => void;

  constructor(emit: (name: string, event: unknown) => void) {
    this.#emit = emit;
  }

  get position(): number {
    return this.#position;
  }

  set position(position: number) {
    if (position === this.#position) return;
    const oldPosition = this.#position;
    this.#position = position;
    this.#emit('queuePositionDidChange', { oldPosition, position });
  }

  splice(start: number, deleteCount: number, items: MediaItem[] = []): MediaItem[] {
    this.splices += 1;
    const next = [...this.items];
    const removed = next.splice(start, deleteCount, ...items);
    this.items = next;
    this.#emit('queueItemsDidChange', this.items);
    return removed;
  }

  replace(items: MediaItem[]): void {
    this.items = items;
    this.#position = -1;
    this.#emit('queueItemsDidChange', this.items);
  }
}

const S = PLAYBACK_STATE;

/** `play()` and the skip calls reject only for these; others are just events. */
const RETHROWN = new Set([
  'CONTENT_EQUIVALENT',
  'CONTENT_RESTRICTED',
  'CONTENT_UNAVAILABLE',
  'CONTENT_UNSUPPORTED',
  'SERVER_ERROR',
  'SUBSCRIPTION_ERROR',
  'UNSUPPORTED_ERROR',
  'USER_INTERACTION_REQUIRED',
]);

const tick = (milliseconds = 0) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

export class FakeMusicKitInstance implements MusicKitInstance {
  isAuthorized = false;
  storefrontId = 'us';
  volume = 1;
  repeatMode: number = REPEAT_MODE.off;
  continuous = false;
  nowPlayingItem: MediaItem | undefined;
  playbackState: number = S.none;
  currentPlaybackTime = 0;
  currentPlaybackDuration = 0;
  readonly queue: FakeQueue;
  /** Names of the calls made, for the few tests that are about the calls. */
  readonly calls: string[] = [];
  /** When set, starting any song fails with this. */
  failure: unknown;
  /** How long loading the next song leaves the player empty. */
  gapMs = 0;
  /** Songs that fail to start, by ID. */
  readonly refused = new Map<string, unknown>();
  api: MusicKitInstance['api'] = { music: () => Promise.reject(new Error('not faked')) };
  readonly #listeners = new Map<string, Set<(event: unknown) => void>>();

  constructor() {
    this.queue = new FakeQueue((name, event) => this.emit(name, event));
  }

  addEventListener(name: string, listener: (event: unknown) => void): void {
    const listeners = this.#listeners.get(name) ?? new Set();
    this.#listeners.set(name, listeners.add(listener));
  }

  removeEventListener(name: string, listener: (event: unknown) => void): void {
    this.#listeners.get(name)?.delete(listener);
  }

  get listenerCount(): number {
    return [...this.#listeners.values()].reduce((total, listeners) => total + listeners.size, 0);
  }

  emit(name: string, event: unknown): void {
    for (const listener of this.#listeners.get(name) ?? []) listener(event);
  }

  async authorize(): Promise<string> {
    this.isAuthorized = true;
    this.emit('authorizationStatusDidChange', { authorizationStatus: 3 });
    return 'user-token';
  }

  async unauthorize(): Promise<void> {
    this.isAuthorized = false;
    this.emit('authorizationStatusDidChange', { authorizationStatus: 0 });
  }

  async me(): Promise<{ subscription: { active: boolean } }> {
    return { subscription: { active: true } };
  }

  async setQueue(options: { items: MediaItemResource[]; startPlaying?: boolean }): Promise<void> {
    this.calls.push(`setQueue ${options.items.length}`);
    await tick();
    if (this.nowPlayingItem) this.#halt();
    this.queue.replace(options.items.map((resource) => new FakeMediaItem(resource)));
    if (options.startPlaying) await this.changeToMediaAtIndex(0);
  }

  async setStationQueue(options: { song: string }): Promise<void> {
    this.calls.push(`setStationQueue ${options.song}`);
  }

  async changeToMediaAtIndex(index: number): Promise<void> {
    this.calls.push(`changeToMediaAtIndex ${index}`);
    if (this.nowPlayingItem) this.#halt();
    this.queue.position = index;
    await tick();
    this.#start();
  }

  async play(): Promise<void> {
    this.calls.push('play');
    if (this.nowPlayingItem) this.#setState(S.playing);
    else this.#quietly(() => this.#start());
  }

  async pause(): Promise<void> {
    this.calls.push('pause');
    this.#setState(S.paused);
  }

  async stop(): Promise<void> {
    this.calls.push('stop');
    this.#halt();
  }

  async skipToNextItem(): Promise<void> {
    const next = this.queue.position + 1;
    if (next < this.queue.items.length) this.queue.position = next;
    else if (this.repeatMode === REPEAT_MODE.all) this.queue.position = 0;
    else return this.#halt();
    await tick();
    this.#quietly(() => this.#start());
  }

  async skipToPreviousItem(): Promise<void> {
    if (this.queue.position > 0) this.queue.position -= 1;
    await tick();
    this.#quietly(() => this.#start());
  }

  async seekToTime(seconds: number): Promise<void> {
    const previous = this.playbackState;
    this.#setState(S.seeking);
    this.currentPlaybackTime = seconds;
    await tick();
    this.#setState(previous);
  }

  /** Plays the current song to its end, as if time had passed. */
  async finishSong(): Promise<void> {
    this.#setState(S.paused);
    this.#setNowPlaying(undefined);
    const last = this.queue.position + 1 >= this.queue.items.length;
    if (this.repeatMode === REPEAT_MODE.one) {
      this.#setState(S.ended);
      this.#setState(S.stopped);
      await tick(this.gapMs);
      this.#start();
      return;
    }
    if (last && this.repeatMode === REPEAT_MODE.off) {
      this.#setState(S.ended);
      this.#setState(S.stopped);
      this.#setState(S.completed);
      this.#setState(S.seeking);
      this.#setState(S.stopped);
      return;
    }
    this.queue.position = last ? 0 : this.queue.position + 1;
    this.#setState(S.ended);
    await tick(this.gapMs);
    try {
      this.#start();
    } catch (error) {
      // Nobody is waiting for an answer here, so this is only an event.
      this.emit('mediaPlaybackError', error);
    }
  }

  /** Reports most failures as an event and carries on, like the real calls. */
  #quietly(work: () => void): void {
    try {
      work();
    } catch (error) {
      if (RETHROWN.has((error as { reason: string }).reason)) throw error;
      this.emit('mediaPlaybackError', error);
    }
  }

  #start(): void {
    const item = this.queue.items[this.queue.position];
    if (!item) return;
    const failure = this.failure ?? this.refused.get(item.id);
    if (failure) {
      this.#setState(S.stopped);
      throw failure;
    }
    (item as FakeMediaItem).playbackType = this.isAuthorized ? 3 : 1;
    this.currentPlaybackTime = 0;
    this.currentPlaybackDuration = this.isAuthorized ? Number(item.attributes['durationInMillis'] ?? 0) / 1000 : 30;
    this.#setNowPlaying(item);
    for (const state of [S.playing, S.waiting, S.loading, S.playing]) this.#setState(state);
  }

  #halt(): void {
    this.#setNowPlaying(undefined);
    this.#setState(S.stopped);
  }

  #setNowPlaying(item: MediaItem | undefined): void {
    this.nowPlayingItem = item;
    this.emit('nowPlayingItemDidChange', { item });
  }

  #setState(state: number): void {
    if (state === this.playbackState) return;
    const oldState = this.playbackState;
    this.playbackState = state;
    this.emit('playbackStateDidChange', { oldState, state, nowPlayingItem: this.nowPlayingItem });
  }
}

export function fakeMusicKit(instance: FakeMusicKitInstance): MusicKitGlobal {
  return { version: 'fake', configure: async () => instance, MediaItem: FakeMediaItem };
}
