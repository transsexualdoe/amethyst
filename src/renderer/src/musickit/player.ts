import { isSameTrack, type Track } from '@shared/track';
import type { Station } from './collections';
import { type MusicError, musicError, toMusicError } from './errors';
import { mediaItemResource, trackFromMediaItem } from './mappers';
import {
  type MediaItem,
  type MediaItemResource,
  type MusicKitItems,
  type MusicKitPlayer,
  PLAYBACK_STATE,
  PLAYBACK_TYPE,
  REPEAT_MODE,
  type RepeatMode,
} from './types';

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused';

export interface QueueEntry {
  /** Unique per row, because the same song can be queued more than once. */
  key: string;
  track: Track;
}

export interface PlayerSnapshot {
  status: PlaybackStatus;
  /** Songs come from a queue the listener controls; stations choose for themselves. */
  mode: 'songs' | 'station' | 'web';
  stationTitle?: string | undefined;
  current: QueueEntry | null;
  /** The whole queue: played songs, the current one, then what is coming up. */
  entries: readonly QueueEntry[];
  /** Index of the current song in `entries`. */
  position: number;
  /** 0 for live radio. */
  durationMs: number;
  isPreview: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  volume: number;
  muted: boolean;
}

export interface PlayOptions {
  startIndex?: number;
  /** Turns shuffle on or off. Leave it out to keep the current mode. */
  shuffle?: boolean;
}

/** A queue and starting point the listener asked for, which may not have loaded yet. */
interface SongTarget {
  kind: 'songs';
  entries: QueueEntry[];
  /** The order to return to when shuffle is turned off; `null` when it is off. */
  natural: QueueEntry[] | null;
  index: number;
}

interface StationTarget {
  kind: 'station';
  station: Station;
  start: (music: MusicKitPlayer) => Promise<unknown>;
}

type Target = SongTarget | StationTarget;

/** MusicKit slows down with very long queues, and nobody hears 2,000 songs in a row. */
const MAX_QUEUE = 2_000;
const KEEP_BEFORE_START = 200;
/** “Previous” goes back to the start of a song that has played for longer than this. */
const RESTART_AFTER_SECONDS = 3;
const MAX_REFUSALS = 5;
/** MusicKit sends bursts of events per change, so they are read together. */
const SETTLE_MS = 20;
/** How long “nothing is playing” may last between two songs. */
const GAP_MS = 1_500;
const LOADING_GAP_MS = 15_000;
/** How long a new choice waits for an earlier one that is still loading. */
const PATIENCE_MS = 1_000;

const CHANGE_EVENTS = [
  'playbackStateDidChange',
  'nowPlayingItemDidChange',
  'queueItemsDidChange',
  'queuePositionDidChange',
  'playbackDurationDidChange',
];

const S = PLAYBACK_STATE;

/**
 * Drives MusicKit's player and describes it as one snapshot.
 *
 * MusicKit announces each change as many small events, with moments in between
 * where nothing seems to be playing. This class hides those, runs one change
 * at a time, and keeps its own shuffle order, because MusicKit's loses songs
 * that are queued twice.
 */
export class PlayerController {
  #music: MusicKitPlayer | null = null;
  #kit: MusicKitItems | null = null;
  readonly #random: () => number;

  #rows: QueueEntry[] = [];
  #natural: QueueEntry[] | null = null;
  readonly #entryOf = new WeakMap<MediaItem, QueueEntry>();
  #keys = 0;

  #target: Target | null = null;
  #station: Station | null = null;
  #onAir: QueueEntry | null = null;
  #liveStopped = false;
  /** Songs that failed after they seemed to start, since the last one that played to its end. */
  #failedInARow = 0;
  /** Whether “nothing is playing” is final, rather than a gap between songs. */
  #ended = true;

  #tail: Promise<unknown> = Promise.resolve();
  #busy = 0;
  #failOperation: ((error: MusicError) => void) | null = null;
  #settleTimer: ReturnType<typeof setTimeout> | undefined;
  #gapTimer: ReturnType<typeof setTimeout> | undefined;

  #shuffle = false;
  #repeat: RepeatMode = 'off';
  #volume = 1;
  #muted = false;

  #snapshot: PlayerSnapshot;
  readonly #listeners = new Set<(snapshot: PlayerSnapshot) => void>();
  readonly #errorListeners = new Set<(error: MusicError, track: Track | null) => void>();
  readonly #seekListeners = new Set<(seconds: number) => void>();

  constructor(options: { random?: () => number } = {}) {
    this.#random = options.random ?? Math.random;
    this.#snapshot = this.#read();
  }

  get snapshot(): PlayerSnapshot {
    return this.#snapshot;
  }

  attach(music: MusicKitPlayer, kit: MusicKitItems): void {
    this.detach();
    this.#music = music;
    this.#kit = kit;
    music.continuous = true;
    music.repeatMode = REPEAT_MODE[this.#repeat];
    this.#applyVolume();
    for (const name of CHANGE_EVENTS) music.addEventListener(name, this.#onChange);
    music.addEventListener('mediaPlaybackError', this.#onPlaybackError);
    music.addEventListener('timedMetadataDidChange', this.#onMetadata);
    this.#publish();
  }

  detach(): void {
    const music = this.#music;
    clearTimeout(this.#settleTimer);
    clearTimeout(this.#gapTimer);
    this.#settleTimer = undefined;
    this.#gapTimer = undefined;
    if (!music) return;
    for (const name of CHANGE_EVENTS) music.removeEventListener(name, this.#onChange);
    music.removeEventListener('mediaPlaybackError', this.#onPlaybackError);
    music.removeEventListener('timedMetadataDidChange', this.#onMetadata);
    this.#music = null;
    this.#kit = null;
  }

  subscribe(listener: (snapshot: PlayerSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /** Reports problems no caller is waiting to hear about. */
  onError(listener: (error: MusicError, track: Track | null) => void): () => void {
    this.#errorListeners.add(listener);
    return () => this.#errorListeners.delete(listener);
  }

  onSeek(listener: (seconds: number) => void): () => void {
    this.#seekListeners.add(listener);
    return () => this.#seekListeners.delete(listener);
  }

  /** Seconds into the current song. Read it whenever it is needed; it is always exact. */
  currentTime(): number {
    if (!this.#music || this.#target || this.#snapshot.current === null || this.#station?.live) return 0;
    return this.#music.currentPlaybackTime;
  }

  // Playing

  /** Replaces the queue with these songs and starts playing. */
  async playTracks(tracks: readonly Track[], options: PlayOptions = {}): Promise<void> {
    const music = this.#connected();
    const shuffle = options.shuffle ?? this.#shuffle;
    const wanted = options.startIndex ?? (shuffle ? Math.floor(this.#random() * tracks.length) : 0);

    const canPlay = (track: Track) =>
      music.isAuthorized ? track.playParams !== undefined : track.previewUrl !== undefined;
    let start = -1;
    const entries: QueueEntry[] = [];
    tracks.forEach((track, index) => {
      if (!canPlay(track)) return;
      if (start === -1 && index >= wanted) start = entries.length;
      entries.push(this.#newEntry(track));
    });
    if (entries.length === 0) throw musicError(music.isAuthorized ? 'unavailable' : 'sign-in-required');
    start = Math.max(start, 0);

    this.#shuffle = shuffle;
    await this.#begin(shuffle ? this.#shuffledTarget(entries, start) : orderedTarget(entries, start));
  }

  async playStation(station: Station): Promise<void> {
    this.#connected();
    await this.#begin({
      kind: 'station',
      station,
      start: (music) => music.setQueue({ items: [stationResource(station)], startPlaying: true }),
    });
  }

  /** Starts a station of songs similar to this one. */
  async playStationFor(track: Track): Promise<void> {
    this.#connected();
    const { catalogId } = track;
    if (!catalogId) throw musicError('unavailable');
    await this.#begin({
      kind: 'station',
      station: {
        kind: 'station',
        id: `song:${catalogId}`,
        source: 'catalog',
        title: `${track.title} Station`,
        live: false,
        ...(track.artwork && { artwork: track.artwork }),
      },
      start: (music) => music.setStationQueue({ song: catalogId, startPlaying: true }),
    });
  }

  async toggle(): Promise<void> {
    const { status, entries } = this.#snapshot;
    if (status === 'paused' && this.#liveStopped && this.#station) return this.playStation(this.#station);
    if (status === 'paused') return this.#run((music) => music.play());
    if (status !== 'idle') return this.pause();
    if (entries.length > 0) await this.#advance(0);
  }

  async pause(): Promise<void> {
    if (!this.#station?.live) return this.#run((music) => music.pause());
    // A live stream cannot be paused, only left and joined again.
    await this.#run(async (music) => {
      await music.stop();
      this.#liveStopped = true;
    });
  }

  async stop(): Promise<void> {
    if (!this.#music) return;
    this.#target = null;
    await this.#run((music) => music.stop());
  }

  async next(): Promise<void> {
    if (this.#station) {
      if (!this.#station.live) await this.#run((music) => music.skipToNextItem());
      return;
    }
    const { entries, position, repeat } = this.#snapshot;
    if (position + 1 < entries.length) await this.#advance(position + 1);
    else if (repeat === 'all' && entries.length > 0) await this.#advance(0);
    else await this.stop();
  }

  async previous(): Promise<void> {
    const { entries, position, status } = this.#snapshot;
    const playing = status === 'playing' || status === 'paused';
    if (playing && this.currentTime() > RESTART_AFTER_SECONDS) return this.seek(0);
    if (this.#station) {
      if (!this.#station.live) await this.#run((music) => music.skipToPreviousItem());
      return;
    }
    if (entries.length === 0) return;
    if (playing && position <= 0) return this.seek(0);
    await this.#begin(this.#targetAt(Math.max(status === 'idle' ? position : position - 1, 0)));
  }

  /** Plays the queue row with this key. */
  async jumpTo(key: string): Promise<void> {
    const index = this.#snapshot.entries.findIndex((entry) => entry.key === key);
    if (index >= 0) await this.#begin(this.#targetAt(index));
  }

  async seek(seconds: number): Promise<void> {
    const { current, durationMs } = this.#snapshot;
    if (!current || durationMs === 0) return;
    const target = Math.min(Math.max(seconds, 0), durationMs / 1_000);
    await this.#run((music) => music.seekToTime(target));
    for (const listener of this.#seekListeners) listener(target);
  }

  // Editing the queue

  /** Says how many songs were added, because some may not be playable. */
  async playNext(tracks: readonly Track[]): Promise<number> {
    return this.#enqueue(tracks, (rows, added, position) => [
      ...rows.slice(0, position + 1),
      ...added,
      ...rows.slice(position + 1),
    ]);
  }

  async playLater(tracks: readonly Track[]): Promise<number> {
    return this.#enqueue(tracks, (rows, added) => [...rows, ...added]);
  }

  /** Moves one row to where another row is now. */
  move(key: string, overKey: string): void {
    this.#edit((music, rows) => {
      const from = rows.findIndex((entry) => entry.key === key);
      const to = rows.findIndex((entry) => entry.key === overKey);
      if (from < 0 || to < 0 || from === to) return;
      const order = [...rows];
      order.splice(to, 0, ...order.splice(from, 1));
      this.#arrange(music, order);
    });
  }

  /** Takes rows out of the queue. The current song stays until it ends. */
  remove(keys: readonly string[]): void {
    const removed = new Set(keys);
    this.#edit((music, rows) => {
      const currentKey = this.#snapshot.current?.key;
      const stays = (entry: QueueEntry) => entry.key === currentKey || !removed.has(entry.key);
      this.#natural = this.#natural?.filter(stays) ?? null;
      this.#arrange(music, rows.filter(stays));
    });
  }

  /** Shows new details of songs in the queue, which plays on undisturbed. */
  updateTracks(tracks: readonly Track[]): void {
    const latest = new Map(tracks.map((track) => [track.id, track]));
    const renewed = new Map<QueueEntry, QueueEntry>();
    const renew = (entry: QueueEntry): QueueEntry => {
      const track = latest.get(entry.track.id);
      if (!track || isSameTrack(track, entry.track)) return entry;
      const known = renewed.get(entry) ?? { ...entry, track };
      renewed.set(entry, known);
      return known;
    };
    const lists = new Map<QueueEntry[], QueueEntry[]>();
    /** The same list stays one list, because the target and the queue may share it. */
    const renewAll = (entries: QueueEntry[]): QueueEntry[] => {
      const next = lists.get(entries) ?? entries.map(renew);
      lists.set(entries, next);
      return next.some((entry, index) => entry !== entries[index]) ? next : entries;
    };
    const items = [...(this.#music?.queue.items ?? []), ...(this.#music?.nowPlayingItem ? [this.#music.nowPlayingItem] : [])];
    for (const item of items) {
      const entry = this.#entryOf.get(item);
      if (entry) this.#entryOf.set(item, renew(entry));
    }
    this.#rows = renewAll(this.#rows);
    this.#natural = this.#natural && renewAll(this.#natural);
    if (this.#target?.kind === 'songs') {
      this.#target.entries = renewAll(this.#target.entries);
      this.#target.natural = this.#target.natural && renewAll(this.#target.natural);
    }
    if (renewed.size > 0) this.#publish();
  }

  /** Empties the list of what is coming up, and nothing else. */
  clearUpcoming(): void {
    this.#edit((music, rows) => {
      const kept = rows.slice(0, music.queue.position + 1);
      const keys = new Set(kept.map((entry) => entry.key));
      this.#natural = this.#natural?.filter((entry) => keys.has(entry.key)) ?? null;
      this.#arrange(music, kept);
    });
  }

  // Modes and volume

  setShuffle(shuffle: boolean): void {
    if (shuffle === this.#shuffle) return;
    this.#shuffle = shuffle;
    this.#edit((music, rows) => {
      if (rows.length === 0) return;
      if (shuffle) {
        const current = rows[music.queue.position];
        const others = rows.filter((entry) => entry !== current);
        this.#natural = rows;
        this.#arrange(music, [...(current ? [current] : []), ...this.#shuffled(others)]);
      } else if (this.#natural) {
        const natural = this.#natural;
        this.#natural = null;
        this.#arrange(music, natural);
      }
    });
    this.#publish();
  }

  setRepeat(repeat: RepeatMode): void {
    this.#repeat = repeat;
    if (this.#music) this.#music.repeatMode = REPEAT_MODE[repeat];
    this.#publish();
  }

  setVolume(volume: number): void {
    this.#volume = Math.min(Math.max(volume, 0), 1);
    this.#muted = false;
    this.#applyVolume();
    this.#publish();
  }

  setMuted(muted: boolean): void {
    this.#muted = muted;
    this.#applyVolume();
    this.#publish();
  }

  // Running one change at a time

  /**
   * Goes to a song or station. A newer choice replaces one that is still
   * loading, and the snapshot shows the choice before MusicKit has acted on it.
   */
  #begin(target: Target): Promise<void> {
    this.#target = target;
    this.#liveStopped = false;
    this.#publish();
    const replaced = () => this.#target !== target;

    return this.#run(async (music) => {
      if (replaced()) return;
      if (target.kind === 'station') {
        this.#station = target.station;
        this.#onAir = null;
        this.#natural = null;
        await target.start(music);
        return;
      }
      if (target.entries !== this.#rows || this.#station) {
        const first = target.entries[target.index]!;
        await music.setQueue({ items: [mediaItemResource(first.track)] });
        if (replaced()) return;
        // MusicKit loads bare IDs one by one, but takes finished items as they are.
        music.queue.splice(0, 1, target.entries.map((entry) => this.#mediaItem(entry)));
        this.#rows = target.entries;
        this.#natural = target.natural;
        this.#station = null;
        this.#onAir = null;
      }
      await music.changeToMediaAtIndex(target.index);
    }, target);
  }

  /** Goes to a queue row, and on to later ones if Apple refuses it, but not past `first` again. */
  async #advance(index: number, first = index): Promise<void> {
    for (let refusals = 1; ; refusals += 1) {
      const target = this.#targetAt(index);
      try {
        await this.#begin(target);
        return;
      } catch (error) {
        const next = this.#rowAfter(index, target.entries.length);
        const isLast = next === null || next === first;
        if (!isRefusal(error as MusicError) || refusals >= MAX_REFUSALS || isLast || this.#target) throw error;
        index = next;
      }
    }
  }

  /** The row that comes next by itself; `null` at the end. */
  #rowAfter(index: number, length: number): number | null {
    if (index + 1 < length) return index + 1;
    return this.#repeat === 'all' && length > 0 ? 0 : null;
  }

  #run(work: (music: MusicKitPlayer) => Promise<unknown>, target: Target | null = null): Promise<void> {
    const previous = this.#tail;
    this.#busy += 1;

    const operation = async () => {
      await withinPatience(previous);
      const music = this.#connected();
      const failed = new Promise<never>((_resolve, reject) => {
        this.#failOperation = reject;
      });
      const fail = this.#failOperation;
      try {
        // MusicKit reports some failures only as an event, and may then never answer.
        await Promise.race([work(music), failed]);
        if (music.nowPlayingItem) this.#ended = false;
      } catch (error) {
        const wasReplaced = target !== null && this.#target !== target;
        if (!wasReplaced) throw toMusicError(error);
      } finally {
        if (this.#failOperation === fail) this.#failOperation = null;
        if (target && this.#target === target) this.#target = null;
        if (!music.nowPlayingItem && !this.#target) this.#ended = true;
      }
    };

    const result = operation().finally(() => {
      this.#busy -= 1;
      this.#syncRows();
      this.#publish();
    });
    this.#tail = result.catch(() => undefined);
    return result;
  }

  /**
   * Changes the queue in place. While a song is being started MusicKit is
   * about to use an index into the queue, so the change waits until after.
   */
  #edit(change: (music: MusicKitPlayer, rows: QueueEntry[]) => void): void {
    const apply = () => {
      if (!this.#music || this.#station) return;
      change(this.#music, this.#rows);
      this.#publish();
    };
    if (this.#busy === 0) apply();
    else this.#tail = this.#tail.then(apply);
  }

  async #enqueue(
    tracks: readonly Track[],
    place: (rows: QueueEntry[], added: QueueEntry[], position: number) => QueueEntry[],
  ): Promise<number> {
    const music = this.#connected();
    const playable = tracks.filter((track) => (music.isAuthorized ? track.playParams : track.previewUrl));
    if (this.#snapshot.status === 'idle') {
      await this.playTracks(tracks, { startIndex: 0 });
      return playable.length;
    }
    if (this.#station) throw musicError('refused');
    if (playable.length === 0) throw musicError(music.isAuthorized ? 'unavailable' : 'sign-in-required');

    const added = playable.map((track) => this.#newEntry(track));
    this.#edit((_music, rows) => {
      const { position } = music.queue;
      if (this.#natural) {
        const currentKey = rows[position]?.key;
        const natural = this.#natural.findIndex((entry) => entry.key === currentKey);
        this.#natural = place(this.#natural, added, natural);
      }
      this.#arrange(music, place(rows, added, position));
    });
    return added.length;
  }

  /**
   * Gives MusicKit a new order with a single splice around the rows that
   * changed. Its position does not follow along, so that is set afterwards.
   */
  #arrange(music: MusicKitPlayer, order: QueueEntry[]): void {
    const rows = this.#rows;
    let start = 0;
    while (start < rows.length && start < order.length && rows[start] === order[start]) start += 1;
    let oldEnd = rows.length;
    let newEnd = order.length;
    while (oldEnd > start && newEnd > start && rows[oldEnd - 1] === order[newEnd - 1]) {
      oldEnd -= 1;
      newEnd -= 1;
    }
    if (start === oldEnd && start === newEnd) return;

    const currentKey = rows[music.queue.position]?.key;
    const items = new Map(music.queue.items.map((item) => [this.#entryFor(item).key, item]));
    this.#rows = order;
    music.queue.splice(
      start,
      oldEnd - start,
      order.slice(start, newEnd).map((entry) => items.get(entry.key) ?? this.#mediaItem(entry)),
    );
    const position = order.findIndex((entry) => entry.key === currentKey);
    if (position >= 0) music.queue.position = position;
  }

  // Building targets

  #targetAt(index: number): SongTarget {
    const waiting = this.#target?.kind === 'songs' ? this.#target : null;
    return {
      kind: 'songs',
      entries: waiting?.entries ?? this.#rows,
      natural: waiting ? waiting.natural : this.#natural,
      index,
    };
  }

  #shuffledTarget(entries: QueueEntry[], start: number): SongTarget {
    const first = entries[start]!;
    const others = this.#shuffled(entries.filter((entry) => entry !== first));
    const order = [first, ...others.slice(0, MAX_QUEUE - 1)];
    const chosen = new Set(order);
    return { kind: 'songs', entries: order, natural: entries.filter((entry) => chosen.has(entry)), index: 0 };
  }

  #shuffled(entries: readonly QueueEntry[]): QueueEntry[] {
    const order = [...entries];
    for (let last = order.length - 1; last > 0; last -= 1) {
      const other = Math.floor(this.#random() * (last + 1));
      [order[last], order[other]] = [order[other]!, order[last]!];
    }
    return order;
  }

  // Reading MusicKit

  readonly #onChange = (): void => {
    const music = this.#music;
    if (!music) return;
    // This state is brief, so it has to be caught as it happens.
    if (music.playbackState === S.completed && this.#busy === 0) this.#ended = true;
    if (music.playbackState === S.ended) this.#failedInARow = 0;
    if (music.nowPlayingItem) this.#ended = false;
    this.#settleTimer ??= setTimeout(() => {
      this.#syncRows();
      this.#publish();
    }, SETTLE_MS);
  };

  readonly #onPlaybackError = (event: unknown): void => {
    const error = toMusicError(event);
    if (this.#failOperation) {
      this.#failOperation(error);
      return;
    }
    const { entries, position, current } = this.#snapshot;
    // MusicKit has already moved its position to the song that failed.
    const failedAt = this.#music?.queue.position ?? position;
    const failed = this.#station ? null : (entries[failedAt]?.track ?? current?.track ?? null);
    for (const listener of this.#errorListeners) listener(error, failed);

    this.#failedInARow += 1;
    const next = this.#rowAfter(failedAt, entries.length);
    // Going round is only worth it while something plays.
    const goesOn = next !== null && next !== failedAt && (next > failedAt || this.#failedInARow < MAX_REFUSALS);
    if (isRefusal(error) && !this.#station && goesOn) {
      this.#advance(next, failedAt).catch((reason: unknown) => {
        for (const listener of this.#errorListeners) listener(toMusicError(reason), null);
      });
      return;
    }
    this.#ended = true;
    this.#publish();
  };

  /** Live stations send the details of the song that is on air. */
  readonly #onMetadata = (event: unknown): void => {
    const station = this.#station;
    if (!station?.live) return;
    const { title, performer } = (event ?? {}) as { title?: unknown; performer?: unknown };
    if (typeof title === 'string' && title !== '') {
      const artist = typeof performer === 'string' ? performer : '';
      if (this.#onAir?.track.title === title && this.#onAir.track.artist === artist) return;
      this.#onAir = this.#newEntry({ ...stationTrack(station), title, artist, album: station.title });
    } else {
      this.#onAir = null;
    }
    this.#publish();
  };

  #publish(): void {
    clearTimeout(this.#settleTimer);
    this.#settleTimer = undefined;
    const snapshot = this.#read();
    if (isSame(this.#snapshot, snapshot)) return;
    this.#snapshot = snapshot;
    for (const listener of this.#listeners) listener(snapshot);
  }

  #read(): PlayerSnapshot {
    const music = this.#music;
    const target = this.#target;
    const station = target ? (target.kind === 'station' ? target.station : null) : this.#station;
    const common = {
      mode: station ? ('station' as const) : ('songs' as const),
      stationTitle: station?.title,
      shuffle: this.#shuffle,
      repeat: this.#repeat,
      volume: this.#volume,
      muted: this.#muted,
    };

    if (target?.kind === 'songs') {
      const current = target.entries[target.index] ?? null;
      const isPreview = music?.isAuthorized !== true;
      const durationMs = isPreview ? 30_000 : (current?.track.durationMs ?? 0);
      const { entries, index: position } = target;
      return { ...common, status: 'loading', current, entries, position, durationMs, isPreview };
    }
    if (target?.kind === 'station') {
      const current = this.#stationEntry(target.station);
      return { ...common, status: 'loading', current, entries: [], position: -1, durationMs: 0, isPreview: false };
    }

    const status = this.#status();
    const entries = this.#rows;
    const position = music?.queue.position ?? -1;
    if (!music || status === 'idle') {
      return { ...common, status: 'idle', current: null, entries, position, durationMs: 0, isPreview: false };
    }

    const item = music.nowPlayingItem;
    const live = station?.live === true;
    const current = live
      ? (this.#onAir ?? this.#stationEntry(station))
      : item
        ? this.#entryFor(item)
        : (entries[position] ?? this.#snapshot.current);
    const isPreview = item ? item.playbackType === PLAYBACK_TYPE.preview : this.#snapshot.isPreview;
    const measured = Math.round(music.currentPlaybackDuration * 1_000);
    const durationMs = live ? 0 : measured || (isPreview ? 30_000 : (current?.track.durationMs ?? 0));
    return { ...common, status, current, entries, position, durationMs, isPreview };
  }

  #status(): PlaybackStatus {
    clearTimeout(this.#gapTimer);
    const music = this.#music;
    const previous = this.#snapshot?.status ?? 'idle';
    if (!music) return 'idle';
    if (this.#liveStopped) return 'paused';

    const state = music.playbackState;
    if (!music.nowPlayingItem) {
      if (this.#ended || previous === 'idle') return 'idle';
      // Probably a gap between two songs. If nothing follows, it was the end.
      const patience = state === S.stopped || state === S.none ? GAP_MS : LOADING_GAP_MS;
      this.#gapTimer = setTimeout(() => {
        this.#ended = true;
        this.#publish();
      }, patience);
      return previous;
    }
    if (state === S.playing) return 'playing';
    if (state === S.paused) return 'paused';
    if (state === S.seeking && previous !== 'idle') return previous;
    return 'loading';
  }

  /** Copies the queue while a station is choosing the songs itself. */
  #syncRows(): void {
    if (!this.#music || !this.#station) return;
    const rows = this.#station.live ? [] : this.#music.queue.items.map((item) => this.#entryFor(item));
    const unchanged = rows.length === this.#rows.length && rows.every((entry, index) => entry === this.#rows[index]);
    if (!unchanged) this.#rows = rows;
  }

  #connected(): MusicKitPlayer {
    if (!this.#music) throw musicError('not-connected');
    return this.#music;
  }

  #applyVolume(): void {
    if (this.#music) this.#music.volume = this.#muted ? 0 : this.#volume;
  }

  #newEntry(track: Track): QueueEntry {
    this.#keys += 1;
    return { key: `q${this.#keys}`, track };
  }

  #entryFor(item: MediaItem): QueueEntry {
    const known = this.#entryOf.get(item);
    if (known) return known;
    const entry = this.#newEntry(trackFromMediaItem(item));
    this.#entryOf.set(item, entry);
    return entry;
  }

  #mediaItem(entry: QueueEntry): MediaItem {
    const item = new this.#kit!.MediaItem(mediaItemResource(entry.track));
    this.#entryOf.set(item, entry);
    return item;
  }

  readonly #stationEntries = new Map<string, QueueEntry>();

  #stationEntry(station: Station): QueueEntry {
    const known = this.#stationEntries.get(station.id);
    if (known) return known;
    const entry = this.#newEntry(stationTrack(station));
    this.#stationEntries.set(station.id, entry);
    return entry;
  }
}

function orderedTarget(entries: QueueEntry[], start: number): SongTarget {
  if (entries.length <= MAX_QUEUE) return { kind: 'songs', entries, natural: null, index: start };
  const from = Math.min(Math.max(start - KEEP_BEFORE_START, 0), entries.length - MAX_QUEUE);
  return { kind: 'songs', entries: entries.slice(from, from + MAX_QUEUE), natural: null, index: start - from };
}

function stationTrack(station: Station): Track {
  return {
    id: station.id,
    source: 'catalog',
    title: station.title,
    artist: station.subtitle ?? '',
    album: '',
    durationMs: 0,
    explicit: false,
    ...(station.artwork && { artwork: station.artwork }),
    ...(station.url && { url: station.url }),
    ...(station.live && { live: true }),
  };
}

function stationResource(station: Station): MediaItemResource {
  return {
    id: station.id,
    type: 'stations',
    attributes: {
      name: station.title,
      isLive: station.live,
      ...(station.artwork && { artwork: { ...station.artwork } }),
      ...(station.url && { url: station.url }),
      playParams: { ...(station.playParams ?? { id: station.id, kind: 'radioStation' }) },
    },
  };
}

/** Failures that belong to one song, so that the next one may well play. */
function isRefusal(error: MusicError): boolean {
  return REFUSALS.has(error.code);
}

const REFUSALS = new Set<MusicError['code']>([
  'unavailable',
  'restricted',
  'not-found',
  'file-missing',
  'file-unsupported',
]);

function isSame(a: PlayerSnapshot, b: PlayerSnapshot): boolean {
  return (Object.keys(b) as (keyof PlayerSnapshot)[]).every((key) => Object.is(a[key], b[key]));
}

/** Waits for earlier work, but not for long: it may never finish. */
async function withinPatience(previous: Promise<unknown>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const patience = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, PATIENCE_MS);
  });
  await Promise.race([previous, patience]);
  clearTimeout(timer);
}
