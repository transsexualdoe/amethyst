/** An `<audio>` element for unit tests, with the order of events Chromium uses. */
export class FakeAudio extends EventTarget {
  #src = '';
  currentTime = 0;
  duration = Number.NaN;
  volume = 1;
  paused = true;
  ended = false;
  seeking = false;
  readyState = 0;
  preload = '';
  /** Addresses that cannot be played. */
  readonly broken = new Set<string>();
  /** How long loading takes. */
  loadMs = 5;
  #play: { resolve: () => void; reject: (error: unknown) => void } | null = null;
  #loads = 0;

  get src(): string {
    return this.#src;
  }

  set src(src: string) {
    this.#src = src;
    this.load();
  }

  removeAttribute(name: string): void {
    if (name === 'src') this.#src = '';
  }

  load(): void {
    const load = (this.#loads += 1);
    this.#play?.reject(new DOMException('interrupted by a new load', 'AbortError'));
    this.#play = null;
    Object.assign(this, { paused: true, ended: false, seeking: false, readyState: 0, currentTime: 0, duration: Number.NaN });
    this.#fire('emptied');
    const src = this.#src;
    if (!src) return;
    setTimeout(() => {
      if (load !== this.#loads) return;
      if (this.broken.has(src)) {
        this.#fire('error');
        this.#play?.reject(new DOMException('no supported source', 'NotSupportedError'));
        this.#play = null;
        return;
      }
      this.readyState = 4;
      this.duration = 200;
      this.#fire('durationchange');
      if (!this.paused) this.#started();
    }, this.loadMs);
  }

  play(): Promise<void> {
    this.paused = false;
    this.ended = false;
    this.#fire('play');
    return new Promise((resolve, reject) => {
      this.#play = { resolve, reject };
      if (this.readyState === 4) this.#started();
    });
  }

  pause(): void {
    if (this.paused) return;
    this.paused = true;
    this.#play?.reject(new DOMException('interrupted by pause()', 'AbortError'));
    this.#play = null;
    this.#fire('pause');
  }

  finish(): void {
    Object.assign(this, { paused: true, ended: true, currentTime: this.duration });
    this.#fire('pause');
    this.#fire('ended');
  }

  /** The drive is pulled out in the middle of a song. */
  break(): void {
    this.#fire('error');
  }

  #started(): void {
    this.#fire('playing');
    this.#play?.resolve();
    this.#play = null;
  }

  #fire(name: string): void {
    this.dispatchEvent(new Event(name));
  }
}
