import type { AudioPart } from '@/files/file-music';
import type { Host } from './host';

/** What Android's player does, sent whenever that changes. */
export interface PlaybackState {
  /** The number of the last wish that Android heard of. */
  seq: number;
  phase: 'empty' | 'loading' | 'ready' | 'ended' | 'failed';
  /** Whether it should play, even if it is still loading. */
  isWanted: boolean;
  /** In seconds. */
  position: number;
  /** In seconds; 0 while it is not known. */
  duration: number;
}

const HAS_METADATA = 1;
const HAS_ENOUGH_DATA = 4;

/**
 * Lets Android play the files, in the shape of an `<audio>` element. A page
 * is put to sleep when the screen goes off, while a player of Android's goes on.
 */
export class NativeAudio extends EventTarget implements AudioPart {
  readonly #host: Host;
  readonly #pathOf: (address: string) => string | undefined;
  #src = '';
  #isLoaded = false;
  /** Goes up with every wish, so that older news can be told apart. */
  #seq = 0;
  #position = 0;
  #readAt = 0;
  #isRunning = false;
  #starting: { resolve: () => void; reject: (error: DOMException) => void } | null = null;

  preload: '' | 'none' | 'metadata' | 'auto' = 'auto';
  /** The buttons of the phone set how loud it is. */
  volume = 1;
  duration = Number.NaN;
  paused = true;
  ended = false;
  seeking = false;
  readyState = 0;

  /** `pathOf` says where the song behind an address is. */
  constructor(host: Host, pathOf: (address: string) => string | undefined) {
    super();
    this.#host = host;
    this.#pathOf = pathOf;
    host.on<PlaybackState>('player.state', (state) => this.#follow(state));
  }

  get src(): string {
    return this.#src;
  }

  set src(src: string) {
    this.#src = src;
    this.load();
  }

  get currentTime(): number {
    if (!this.#isRunning) return this.#position;
    const seconds = this.#position + (performance.now() - this.#readAt) / 1_000;
    return this.duration > 0 ? Math.min(seconds, this.duration) : seconds;
  }

  set currentTime(seconds: number) {
    this.#setPosition(seconds);
    this.ended = false;
    if (!this.#isLoaded) return;
    this.seeking = true;
    this.#fire('seeking');
    this.#wish('player.seek', { position: seconds });
  }

  removeAttribute(name: string): void {
    if (name === 'src') this.#src = '';
  }

  load(): void {
    this.#interrupt('interrupted by a new load');
    this.#isRunning = false;
    Object.assign(this, { paused: true, ended: false, seeking: false, readyState: 0, duration: Number.NaN });
    this.#setPosition(0);
    if (!this.#src && this.#isLoaded) this.#wish('player.unload');
    this.#isLoaded = false;
  }

  play(): Promise<void> {
    const path = this.#pathOf(this.#src);
    if (!path) return Promise.reject(new DOMException('no such file', 'NotSupportedError'));
    this.#interrupt('interrupted by another call to play');
    this.paused = false;
    this.#fire('play');
    const started = new Promise<void>((resolve, reject) => {
      this.#starting = { resolve, reject };
    });
    if (this.#isLoaded && !this.ended) {
      this.#wish('player.play');
    } else {
      const position = this.ended ? 0 : this.#position;
      this.ended = false;
      this.#isLoaded = true;
      this.#setPosition(position);
      this.#wish('player.load', { path, position });
    }
    return started;
  }

  pause(): void {
    if (this.paused) return;
    this.#setPosition(this.currentTime);
    this.#isRunning = false;
    this.paused = true;
    this.#fire('pause');
    this.#interrupt('interrupted by a call to pause');
    if (this.#isLoaded) this.#wish('player.pause');
  }

  #wish(method: string, params: Record<string, unknown> = {}): void {
    this.#seq += 1;
    this.#host.send(method, { ...params, seq: this.#seq });
  }

  #follow({ seq, phase, isWanted, position, duration }: PlaybackState): void {
    if (seq !== this.#seq || !this.#isLoaded || phase === 'empty') return;
    this.#setPosition(position);
    this.#isRunning = phase === 'ready' && isWanted;
    if (duration > 0 && duration !== this.duration) {
      this.duration = duration;
      this.readyState = Math.max(this.readyState, HAS_METADATA);
      this.#fire('durationchange');
    }
    if (phase === 'failed') return this.#fail();
    if (phase === 'ended') {
      if (this.ended) return;
      this.ended = true;
      this.paused = true;
      this.#fire('ended');
      return;
    }

    // The lock screen, a headset or a phone call can change this too.
    if (isWanted === this.paused) {
      this.paused = !isWanted;
      this.#fire(isWanted ? 'play' : 'pause');
      if (!isWanted) this.#interrupt('paused by Android');
    }
    if (phase === 'loading') {
      this.readyState = Math.min(this.readyState, HAS_METADATA);
      this.#fire('waiting');
      return;
    }
    const wasReady = this.readyState === HAS_ENOUGH_DATA;
    this.readyState = HAS_ENOUGH_DATA;
    if (!wasReady) this.#fire('canplay');
    if (this.seeking) {
      this.seeking = false;
      this.#fire('seeked');
    }
    if (this.paused) return;
    this.#fire('playing');
    this.#starting?.resolve();
    this.#starting = null;
  }

  #fail(): void {
    this.#isLoaded = false;
    this.paused = true;
    const starting = this.#starting;
    this.#starting = null;
    this.#fire('error');
    starting?.reject(new DOMException('this file cannot be played', 'NotSupportedError'));
  }

  #interrupt(reason: string): void {
    this.#starting?.reject(new DOMException(reason, 'AbortError'));
    this.#starting = null;
  }

  #setPosition(seconds: number): void {
    this.#position = seconds;
    this.#readAt = performance.now();
  }

  #fire(name: string): void {
    this.dispatchEvent(new Event(name));
  }
}
