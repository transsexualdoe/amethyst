import { setTimeout as sleep } from 'node:timers/promises';

/** Bluetooth devices cannot follow more than about twenty changes a second. */
const MIN_GAP_MS = 50;

interface MotorOptions {
  /** The value of full speed. */
  max: number;
  gapMs: number | undefined;
  write: (value: number) => Promise<void>;
}

/**
 * One output of one device. While a value is on its way, only the newest of
 * the values that follow is kept, so a slow device never falls behind.
 */
export class Motor {
  readonly #options: MotorOptions;
  #target = 0;
  #sent = 0;
  #isSending = false;

  constructor(options: MotorOptions) {
    this.#options = options;
  }

  /** Sets the speed as a share of full speed. It is rounded down, so that a limit is never passed. */
  run(level: number): void {
    // The tiny amount makes up for shares such as 0.55 × 20 = 10.999….
    this.#target = Math.floor(level * this.#options.max + 1e-9);
    if (!this.#isSending) void this.#send();
  }

  /** Forgets everything, because all devices were just told to stop. */
  reset(): void {
    this.#target = 0;
    this.#sent = 0;
  }

  async #send(): Promise<void> {
    this.#isSending = true;
    while (this.#target !== this.#sent) {
      const value = this.#target;
      this.#sent = value;
      try {
        await this.#options.write(value);
      } catch (error) {
        console.warn('A device did not accept a command:', error);
        // Not known any more, so the next value is sent whatever it is.
        this.#sent = -1;
        break;
      }
      await sleep(Math.max(this.#options.gapMs ?? 0, MIN_GAP_MS));
    }
    this.#isSending = false;
  }
}
