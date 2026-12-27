import { type HapticsSettings, type HapticsStatus, isIntifaceUrl, type StopReason } from '@shared/haptics';
import type { DeviceConnection, IntifaceOptions } from './connection';

type HapticsConfig = Pick<HapticsSettings, 'enabled' | 'url' | 'maxIntensity'>;

interface HapticsManagerOptions {
  connect: (options: IntifaceOptions) => Promise<DeviceConnection>;
  onStatus: (status: HapticsStatus) => void;
  /** Pauses between attempts to find Intiface; the last one repeats. */
  retryDelaysMs?: number[];
  /** Devices stop when the page says nothing for this long. */
  silenceLimitMs?: number;
  answerLimitMs?: number;
}

const RETRY_DELAYS_MS = [2_000, 4_000, 8_000];
const SILENCE_LIMIT_MS = 600;
const ANSWER_LIMIT_MS = 1_500;

/**
 * The only way to the devices, and the place where all safety rules live. The
 * page asks for a level many times a second. When it stops asking, because it
 * paused, crashed or hung, the devices stop too.
 */
export class HapticsManager {
  readonly #options: HapticsManagerOptions;
  #config: HapticsConfig = { enabled: false, url: '', maxIntensity: 0 };
  #status: HapticsStatus = { connection: 'off', devices: [], stopped: null };
  #connection: DeviceConnection | undefined;
  /** What the page asked for last, or `null` while the devices rest. */
  #level: number | null = null;
  /** Goes up with every new attempt, so that late answers can be ignored. */
  #attempt = 0;
  #failures = 0;
  #retryTimer: NodeJS.Timeout | undefined;
  #silenceTimer: NodeJS.Timeout | undefined;

  constructor(options: HapticsManagerOptions) {
    this.#options = options;
  }

  get status(): HapticsStatus {
    return this.#status;
  }

  configure({ enabled, url, maxIntensity }: HapticsConfig): void {
    const before = this.#config;
    this.#config = { enabled, url, maxIntensity };
    if (enabled !== before.enabled || (enabled && url !== before.url)) this.reconnect();
    else if (this.#level !== null) this.#run(this.#level);
  }

  /** Sets the level from 0 to 1, before the limit; `null` lets the devices rest. */
  drive(level: number | null): void {
    if (level === null) {
      this.rest();
      return;
    }
    if (!this.#connection || this.#status.stopped) return;
    clearTimeout(this.#silenceTimer);
    this.#silenceTimer = setTimeout(() => this.rest(), this.#options.silenceLimitMs ?? SILENCE_LIMIT_MS);
    this.#run(Number.isFinite(level) ? Math.min(Math.max(level, 0), 1) : 0);
  }

  /** Stops the devices until the page drives them again. */
  rest(): void {
    clearTimeout(this.#silenceTimer);
    if (this.#level === null) return;
    this.#level = null;
    void this.#stopDevices();
  }

  /** Stops the devices until the user resumes. */
  stop(reason: StopReason): void {
    if (!this.#config.enabled) return;
    clearTimeout(this.#silenceTimer);
    this.#level = null;
    void this.#stopDevices();
    this.#update({ stopped: reason });
  }

  resume(): void {
    this.#update({ stopped: null });
  }

  async scan(): Promise<void> {
    await this.#connection?.scan();
  }

  /** Starts over with a new connection, and leaves the devices still until then. */
  reconnect(): void {
    void this.#hangUp();
    this.#failures = 0;
    const { enabled, url } = this.#config;
    if (!enabled) this.#update({ connection: 'off', devices: [], stopped: null });
    else if (!isIntifaceUrl(url)) this.#update({ connection: 'bad-address', devices: [] });
    else {
      this.#update({ connection: 'connecting', devices: [] });
      void this.#connect();
    }
  }

  /** Stops the devices and hangs up for good. */
  async dispose(): Promise<void> {
    this.#config = { ...this.#config, enabled: false };
    this.#update({ connection: 'off', devices: [], stopped: null });
    await this.#hangUp();
  }

  #run(level: number): void {
    this.#level = level;
    this.#connection?.run(level * this.#config.maxIntensity);
  }

  /** Without a confirmation it hangs up, because Intiface stops all devices of an app that is gone. */
  async #stopDevices(): Promise<void> {
    const connection = this.#connection;
    try {
      await connection?.stop();
    } catch (error) {
      console.warn('Intiface did not confirm the stop, so Amethyst hangs up:', error);
      connection?.close();
      if (connection === this.#connection) this.#waitForIntiface();
    }
  }

  async #connect(): Promise<void> {
    this.#attempt += 1;
    const attempt = this.#attempt;
    const isCurrent = () => attempt === this.#attempt;
    try {
      const connection = await this.#options.connect({
        url: this.#config.url,
        answerLimitMs: this.#options.answerLimitMs ?? ANSWER_LIMIT_MS,
        onDevices: () => {
          if (isCurrent()) this.#update({ devices: this.#connection?.devices ?? [] });
        },
        onClose: () => {
          if (isCurrent()) this.#lose();
        },
      });
      if (!isCurrent()) {
        connection.close();
        return;
      }
      this.#connection = connection;
      this.#failures = 0;
      this.#update({ connection: 'connected', devices: connection.devices });
    } catch {
      if (isCurrent()) this.#waitForIntiface();
    }
  }

  /** Devices that were running must not start again by themselves, maybe minutes later. */
  #lose(): void {
    clearTimeout(this.#silenceTimer);
    if (this.#level !== null) this.#update({ stopped: 'connection-lost' });
    this.#level = null;
    this.#waitForIntiface();
  }

  #waitForIntiface(): void {
    this.#connection = undefined;
    this.#update({ connection: 'waiting', devices: [] });
    const delays = this.#options.retryDelaysMs ?? RETRY_DELAYS_MS;
    const delay = delays[Math.min(this.#failures, delays.length - 1)] ?? 0;
    this.#failures += 1;
    clearTimeout(this.#retryTimer);
    this.#retryTimer = setTimeout(() => void this.#connect(), delay);
  }

  async #hangUp(): Promise<void> {
    this.#attempt += 1;
    clearTimeout(this.#retryTimer);
    clearTimeout(this.#silenceTimer);
    this.#level = null;
    const connection = this.#connection;
    this.#connection = undefined;
    await connection?.stop().catch(() => {});
    connection?.close();
  }

  #update(change: Partial<HapticsStatus>): void {
    const next = { ...this.#status, ...change };
    if (JSON.stringify(next) === JSON.stringify(this.#status)) return;
    this.#status = next;
    this.#options.onStatus(next);
  }
}
