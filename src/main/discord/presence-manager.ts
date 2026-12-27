import { setTimeout as sleep } from 'node:timers/promises';
import type { PlaybackSnapshot, PresenceStatus } from '@shared/presence';
import { buildActivity } from './activity';
import { DiscordRejectedError, type ConnectOptions, type DiscordConnection } from './connection';
import { UpdateGate } from './update-gate';

interface PresenceManagerOptions {
  connect: (options: ConnectOptions) => Promise<DiscordConnection>;
  onStatus: (status: PresenceStatus) => void;
  /** Pauses between attempts to find Discord; the last one repeats. */
  retryDelaysMs?: number[];
}

interface PresenceConfig {
  enabled: boolean;
  clientId: string;
}

/** Discord drops updates beyond five in twenty seconds. */
const UPDATE_LIMIT = { limit: 5, windowMs: 20_000 };
const RETRY_DELAYS_MS = [3_000, 5_000, 10_000, 15_000];
/** How long to wait for Discord to clear the profile before hanging up. */
const FAREWELL_MS = 500;

/**
 * Keeps the Discord profile in step with the player. It connects when switched
 * on, waits quietly while Discord is closed, and shows the current song again
 * as soon as Discord returns.
 */
export class PresenceManager {
  readonly #options: PresenceManagerOptions;
  readonly #gate: UpdateGate<PlaybackSnapshot | null>;
  #config: PresenceConfig = { enabled: false, clientId: '' };
  #status: PresenceStatus = { state: 'off' };
  #latest: PlaybackSnapshot | null = null;
  #connection: DiscordConnection | undefined;
  /** Goes up with every new attempt, so that late answers can be ignored. */
  #attempt = 0;
  #failures = 0;
  #retryTimer: NodeJS.Timeout | undefined;

  constructor(options: PresenceManagerOptions) {
    this.#options = options;
    this.#gate = new UpdateGate({ ...UPDATE_LIMIT, send: (snapshot) => this.#show(snapshot) });
  }

  get status(): PresenceStatus {
    return this.#status;
  }

  configure(config: PresenceConfig): void {
    if (config.enabled === this.#config.enabled && config.clientId === this.#config.clientId) return;
    this.#config = { enabled: config.enabled, clientId: config.clientId };
    this.reconnect();
  }

  /** Sets what is playing. It is remembered while Discord is away. */
  publish(snapshot: PlaybackSnapshot | null): void {
    this.#latest = snapshot;
    if (this.#connection) this.#gate.push(snapshot);
  }

  /** Starts over with a new connection, for example after a refusal. */
  reconnect(): void {
    void this.#hangUp();
    this.#failures = 0;
    if (!this.#config.enabled) {
      this.#setStatus({ state: 'off' });
    } else if (!this.#config.clientId) {
      this.#setStatus({ state: 'needs-id' });
    } else {
      this.#setStatus({ state: 'connecting' });
      void this.#connect();
    }
  }

  /** Clears the profile and stops for good. */
  async dispose(): Promise<void> {
    this.#config = { enabled: false, clientId: '' };
    await this.#hangUp();
  }

  async #connect(): Promise<void> {
    this.#attempt += 1;
    const attempt = this.#attempt;
    const isCurrent = () => attempt === this.#attempt;

    try {
      const connection = await this.#options.connect({
        clientId: this.#config.clientId,
        onClose: () => {
          if (!isCurrent()) return;
          this.#connection = undefined;
          this.#gate.clear();
          this.#waitForDiscord();
        },
      });
      if (!isCurrent()) {
        connection.close();
        return;
      }
      this.#connection = connection;
      this.#failures = 0;
      this.#setStatus({ state: 'connected', ...(connection.user && { user: connection.user }) });
      if (this.#latest) this.#gate.push(this.#latest);
    } catch (error) {
      if (!isCurrent()) return;
      if (error instanceof DiscordRejectedError) this.#setStatus({ state: 'rejected', reason: error.message });
      else this.#waitForDiscord();
    }
  }

  /** The status stays “waiting” across attempts, so the indicator is calm. */
  #waitForDiscord(): void {
    this.#setStatus({ state: 'waiting' });
    const delays = this.#options.retryDelaysMs ?? RETRY_DELAYS_MS;
    const delay = delays[Math.min(this.#failures, delays.length - 1)] ?? 0;
    this.#failures += 1;
    clearTimeout(this.#retryTimer);
    this.#retryTimer = setTimeout(() => void this.#connect(), delay);
  }

  async #hangUp(): Promise<void> {
    this.#attempt += 1;
    clearTimeout(this.#retryTimer);
    this.#gate.clear();
    const connection = this.#connection;
    this.#connection = undefined;
    if (!connection) return;

    await Promise.race([connection.setActivity(null).catch(() => {}), sleep(FAREWELL_MS, undefined, { ref: false })]);
    connection.close();
  }

  #show(snapshot: PlaybackSnapshot | null): void {
    this.#connection?.setActivity(buildActivity(snapshot, Date.now())).catch((error: unknown) => {
      console.warn('Discord did not accept the activity:', error);
    });
  }

  #setStatus(status: PresenceStatus): void {
    if (JSON.stringify(status) === JSON.stringify(this.#status)) return;
    this.#status = status;
    this.#options.onStatus(status);
  }
}
