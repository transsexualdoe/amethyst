interface UpdateGateOptions<T> {
  /** How many updates may go out in any one window. */
  limit: number;
  windowMs: number;
  send: (value: T) => void;
}

/**
 * Discord ignores presence updates that arrive too quickly. This lets updates
 * through at once while there is room. After that it holds only the newest one,
 * so what finally appears is always what is playing now.
 */
export class UpdateGate<T> {
  readonly #options: UpdateGateOptions<T>;
  #sentAt: number[] = [];
  #waiting: { value: T } | undefined;
  #timer: NodeJS.Timeout | undefined;

  constructor(options: UpdateGateOptions<T>) {
    this.#options = options;
  }

  push(value: T): void {
    this.#waiting = { value };
    if (!this.#timer) this.#release();
  }

  /** Drops an update that is still waiting. */
  clear(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#waiting = undefined;
  }

  #release(): void {
    this.#timer = undefined;
    if (!this.#waiting) return;

    const now = Date.now();
    this.#sentAt = this.#sentAt.filter((time) => now - time < this.#options.windowMs);
    const oldest = this.#sentAt[0];
    if (oldest !== undefined && this.#sentAt.length >= this.#options.limit) {
      this.#timer = setTimeout(() => this.#release(), oldest + this.#options.windowMs - now);
      return;
    }

    const { value } = this.#waiting;
    this.#waiting = undefined;
    this.#sentAt.push(now);
    this.#options.send(value);
  }
}
