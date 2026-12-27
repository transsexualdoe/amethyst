import type { Track } from '@shared/track';
import type { Station } from '@/musickit/collections';
import { type MusicError, musicError } from '@/musickit/errors';
import type { PlayerSnapshot, PlayOptions } from '@/musickit/player';
import type { RepeatMode } from '@/musickit/types';
import type { MusicPlayer, PlaybackEngine } from './music-player';

export interface Engines {
  /** Apple Music through a developer token. */
  apple: MusicPlayer;
  /** Music files on this PC. */
  files: MusicPlayer;
  /** Apple's own web player, which also starts songs by itself. */
  web: PlaybackEngine;
}

/** A page that was told to pause while it loaded a song may start it all the same. */
const YIELD_MS = 1_500;

/**
 * Joins the engines to one player for the rest of the app. The engine that
 * starts a song takes over, and the one before it stops.
 */
export class Deck implements MusicPlayer {
  readonly #engines: Engines;
  readonly #listeners = new Set<(snapshot: PlayerSnapshot) => void>();
  #active: PlaybackEngine;
  /** The engine the listener chose last. It takes over once it has something to play. */
  #invited: PlaybackEngine | null = null;
  #wasWebPlaying = false;
  #webYieldsUntil = 0;

  constructor(engines: Engines) {
    this.#engines = engines;
    this.#active = engines.apple;
    for (const engine of Object.values(engines) as PlaybackEngine[]) {
      engine.subscribe((snapshot) => this.#onChange(engine, snapshot));
    }
  }

  get snapshot(): PlayerSnapshot {
    return this.#active.snapshot;
  }

  subscribe(listener: (snapshot: PlayerSnapshot) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  onSeek(listener: (seconds: number) => void): () => void {
    const { apple, files, web } = this.#engines;
    const ends = [apple, files, web].map((engine) => engine.onSeek(listener));
    return () => ends.forEach((end) => end());
  }

  onError(listener: (error: MusicError, track: Track | null) => void): () => void {
    const { apple, files } = this.#engines;
    const ends = [apple, files].map((engine) => engine.onError(listener));
    return () => ends.forEach((end) => end());
  }

  currentTime = (): number => this.#active.currentTime();
  toggle = (): Promise<void> => this.#active.toggle();
  pause = (): Promise<void> => this.#active.pause();
  stop = (): Promise<void> => this.#active.stop();
  next = (): Promise<void> => this.#active.next();
  previous = (): Promise<void> => this.#active.previous();
  seek = (seconds: number): Promise<void> => this.#active.seek(seconds);

  /** Plays the songs in the list that belong to the same engine as the first one. */
  async playTracks(tracks: readonly Track[], options: PlayOptions = {}): Promise<void> {
    const { startIndex } = options;
    const first = tracks[startIndex ?? 0];
    if (!first) throw musicError('unavailable');
    const engine = this.#engineFor(first);
    const fits = (track: Track) => this.#engineFor(track) === engine;
    const start = startIndex === undefined ? undefined : tracks.slice(0, startIndex).filter(fits).length;
    await this.#invite(engine).playTracks(tracks.filter(fits), {
      ...options,
      ...(start !== undefined && { startIndex: start }),
    });
  }

  playStation = (station: Station): Promise<void> => this.#invite(this.#engines.apple).playStation(station);
  playStationFor = (track: Track): Promise<void> => this.#invite(this.#engines.apple).playStationFor(track);
  playNext = (tracks: readonly Track[]): Promise<number> => this.#enqueue('playNext', tracks);
  playLater = (tracks: readonly Track[]): Promise<number> => this.#enqueue('playLater', tracks);

  async jumpTo(key: string): Promise<void> {
    await this.#withQueue?.jumpTo(key);
  }

  /** For when the web player was turned off, so that shuffle and repeat are the app's own again. */
  leaveWeb(): void {
    const { apple, web } = this.#engines;
    if (this.#active !== web) return;
    this.#active = apple;
    this.#announce();
  }

  move(key: string, overKey: string): void {
    this.#withQueue?.move(key, overKey);
  }

  remove(keys: readonly string[]): void {
    this.#withQueue?.remove(keys);
  }

  clearUpcoming(): void {
    this.#withQueue?.clearUpcoming();
  }

  setShuffle(shuffle: boolean): void {
    for (const engine of this.#sharingModes) engine.setShuffle(shuffle);
  }

  setRepeat(repeat: RepeatMode): void {
    for (const engine of this.#sharingModes) engine.setRepeat(repeat);
  }

  setVolume(volume: number): void {
    const { apple, files, web } = this.#engines;
    for (const engine of [apple, files, web]) engine.setVolume(volume);
  }

  setMuted(muted: boolean): void {
    const { apple, files, web } = this.#engines;
    for (const engine of [apple, files, web]) engine.setMuted(muted);
  }

  #engineFor(track: Track): MusicPlayer {
    return track.source === 'file' ? this.#engines.files : this.#engines.apple;
  }

  /** The active engine, if it has a queue that can be changed here. */
  get #withQueue(): MusicPlayer | null {
    const { apple, files } = this.#engines;
    return [apple, files].find((engine) => engine === this.#active) ?? null;
  }

  /** Apple's page keeps shuffle and repeat to itself. */
  get #sharingModes(): PlaybackEngine[] {
    const { apple, files, web } = this.#engines;
    return this.#active === web ? [web] : [apple, files];
  }

  async #enqueue(place: 'playNext' | 'playLater', tracks: readonly Track[]): Promise<number> {
    const first = tracks[0];
    if (!first) return 0;
    const engine = this.#engineFor(first);
    if (this.snapshot.status === 'idle') this.#invite(engine);
    else if (engine !== this.#active) throw musicError('mixed-queue');
    return engine[place](tracks.filter((track) => this.#engineFor(track) === engine));
  }

  #invite(engine: MusicPlayer): MusicPlayer {
    this.#invited = engine;
    return engine;
  }

  #onChange(engine: PlaybackEngine, snapshot: PlayerSnapshot): void {
    const { web } = this.#engines;
    if (engine === web) {
      this.#shareVolume(snapshot);
      const hasStarted = snapshot.status === 'playing' && !this.#wasWebPlaying;
      this.#wasWebPlaying = snapshot.status === 'playing';
      if (hasStarted && this.#active !== web) {
        if (Date.now() < this.#webYieldsUntil) {
          void web.pause();
          return;
        }
        this.#activate(web);
      }
    } else if (engine !== this.#active && snapshot.status !== 'idle') {
      if (engine === this.#invited) this.#activate(engine);
      else if (snapshot.status === 'playing') void engine.stop();
    }
    if (engine !== this.#active) return;
    if (engine !== web) this.#shareModes(snapshot);
    this.#announce();
  }

  #activate(engine: PlaybackEngine): void {
    const { web } = this.#engines;
    const before = this.#active;
    this.#active = engine;
    this.#invited = engine;
    const others = new Set([before]);
    if (engine !== web) {
      // The page may be loading a song although it is not the active one.
      others.add(web);
      const { status } = web.snapshot;
      const isBusy = status === 'loading' || status === 'playing';
      this.#webYieldsUntil = isBusy ? Date.now() + YIELD_MS : 0;
    }
    for (const other of others) other.stop().catch(() => undefined);
  }

  #shareVolume({ volume, muted }: PlayerSnapshot): void {
    const { apple, files } = this.#engines;
    for (const engine of [apple, files]) {
      if (engine.snapshot.volume !== volume) engine.setVolume(volume);
      if (engine.snapshot.muted !== muted) engine.setMuted(muted);
    }
  }

  /** A list can be started with shuffle on, which then counts for the other engine too. */
  #shareModes({ shuffle, repeat }: PlayerSnapshot): void {
    const { apple, files } = this.#engines;
    for (const engine of [apple, files]) {
      if (engine === this.#active) continue;
      if (engine.snapshot.shuffle !== shuffle) engine.setShuffle(shuffle);
      if (engine.snapshot.repeat !== repeat) engine.setRepeat(repeat);
    }
  }

  #announce(): void {
    const { snapshot } = this;
    for (const listener of this.#listeners) listener(snapshot);
  }
}
