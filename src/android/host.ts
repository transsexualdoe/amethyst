import type { Unsubscribe } from '@shared/bridge';

/** The object that Android's WebView puts into the page. Only text goes through it. */
export interface HostPort {
  postMessage(text: string): void;
  onmessage: ((event: { data: string }) => void) | null;
}

interface Answer {
  id: number;
  value?: unknown;
  error?: { message: string; code?: string };
}

interface HostEvent {
  event: string;
  value: unknown;
}

/** Asks the Android app to do things, and hears from it. */
export class Host {
  readonly #port: HostPort;
  readonly #waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  readonly #listeners = new Map<string, Set<(value: never) => void>>();
  #calls = 0;

  constructor(port: HostPort) {
    this.#port = port;
    port.onmessage = ({ data }) => this.#receive(JSON.parse(data) as Answer | HostEvent);
  }

  /** Errors carry the same codes as in Node.js, such as `ENOENT`. */
  call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    const id = (this.#calls += 1);
    return new Promise<T>((resolve, reject) => {
      this.#waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
      // oxlint-disable-next-line unicorn/require-post-message-target-origin -- this port only leads to the app
      this.#port.postMessage(JSON.stringify({ id, method, params }));
    });
  }

  /** For calls whose answer nobody needs. */
  send(method: string, params: Record<string, unknown> = {}): void {
    this.call(method, params).catch((error: unknown) => console.warn(`“${method}” failed:`, error));
  }

  on<T>(event: string, listener: (value: T) => void): Unsubscribe {
    const listeners = this.#listeners.get(event) ?? new Set();
    this.#listeners.set(event, listeners.add(listener));
    return () => void listeners.delete(listener);
  }

  #receive(message: Answer | HostEvent): void {
    if ('event' in message) {
      for (const listener of this.#listeners.get(message.event) ?? []) listener(message.value as never);
      return;
    }
    const { id, value, error } = message;
    const waiting = this.#waiting.get(id);
    this.#waiting.delete(id);
    if (error) waiting?.reject(Object.assign(new Error(error.message), { code: error.code }));
    else waiting?.resolve(value);
  }
}
