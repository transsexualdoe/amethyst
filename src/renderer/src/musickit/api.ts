import { httpStatus, musicError, toMusicError } from './errors';
import type { Resource, ResourceList } from './resources';
import type { MusicKitInstance } from './types';

export type ApiRequest = MusicKitInstance['api']['music'];

type Parameters = Record<string, string | number | undefined>;

interface AllOptions {
  parameters?: Parameters;
  pageSize?: number;
  signal?: AbortSignal;
  onProgress?: (loaded: number, total: number | undefined) => void;
}

const MAX_ATTEMPTS = 4;
/** Apple answers quickly, but slows down apps that ask for too much at once. */
const MAX_CONCURRENT = 4;

/** Apple Music's HTTP API, with retries and complete lists. */
export class AppleMusicApi {
  readonly #request: ApiRequest;
  readonly #retryDelayMs: number;

  constructor(options: { request: ApiRequest; retryDelayMs?: number }) {
    this.#request = options.request;
    this.#retryDelayMs = options.retryDelayMs ?? 600;
  }

  async get<T = ResourceList>(path: string, parameters?: Parameters, signal?: AbortSignal): Promise<T> {
    for (let attempt = 1; ; attempt += 1) {
      signal?.throwIfAborted();
      try {
        const { data } = await this.#request(path, parameters && definedOnly(parameters));
        return data as T;
      } catch (error) {
        const status = httpStatus(error);
        const temporary = status === 429 || (status !== undefined && status >= 500);
        if (!temporary || attempt === MAX_ATTEMPTS) throw explain(error, path);
        await delay(this.#retryDelayMs * 2 ** (attempt - 1), signal);
      }
    }
  }

  /** Makes a change. It is never repeated, because a failed answer may hide a success. */
  async send<T = unknown>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body?: unknown,
    parameters?: Parameters,
  ): Promise<T> {
    try {
      const { data } = await this.#request(path, parameters && definedOnly(parameters), {
        fetchOptions: {
          method,
          ...(body !== undefined && {
            body: JSON.stringify(body),
            headers: { 'Content-Type': 'application/json' },
          }),
        },
      });
      return data as T;
    } catch (error) {
      throw explain(error, path);
    }
  }

  /** Loads every page of a list, in order. */
  async all(path: string, options: AllOptions = {}): Promise<Resource[]> {
    const { parameters, pageSize = 100, signal, onProgress } = options;
    const page = (offset: number) => this.get(path, { ...parameters, limit: pageSize, offset }, signal);

    const first = await page(0);
    const pages: Resource[][] = [first.data ?? []];
    const total = first.meta?.total;
    let loaded = pages[0]!.length;
    onProgress?.(loaded, total);

    if (total === undefined) {
      // Without a total there is no telling how many pages to ask for at once.
      let next = first.next;
      while (next) {
        const { data = [], next: following } = await page(loaded);
        if (data.length === 0) break;
        pages.push(data);
        loaded += data.length;
        onProgress?.(loaded, undefined);
        next = following;
      }
      return pages.flat();
    }

    // Apple may return shorter pages than asked for, so step by what it gave.
    const step = loaded;
    if (step === 0) return [];
    const offsets: number[] = [];
    for (let offset = step; offset < total; offset += step) offsets.push(offset);

    await inParallel(offsets, MAX_CONCURRENT, async (offset) => {
      const { data = [] } = await this.get(path, { ...parameters, limit: step, offset }, signal);
      pages[offset / step] = data;
      loaded += data.length;
      onProgress?.(loaded, total);
      signal?.throwIfAborted();
    });
    return pages.flat();
  }
}

/** Runs `work` for every item, `limit` at a time, and stops at the first failure. */
async function inParallel<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (!failed && next < items.length) {
      const item = items[next]!;
      next += 1;
      try {
        await work(item);
      } catch (error) {
        failed = true;
        throw error;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

function explain(error: unknown, path: string) {
  const status = httpStatus(error);
  const personal = path.includes('/me/') || path.endsWith('/me');
  // Apple answers 401 for a bad developer token and 403 for a bad user token,
  // but a personal request with a good developer token also gets 401 or 403.
  if (personal && (status === 401 || status === 403)) return musicError('sign-in-expired', error);
  return toMusicError(error);
}

function definedOnly(parameters: Parameters): Record<string, string | number> {
  return Object.fromEntries(Object.entries(parameters).filter(([, value]) => value !== undefined)) as Record<
    string,
    string | number
  >;
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        reject(signal.reason as Error);
      },
      { once: true },
    );
  });
}
