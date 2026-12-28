import type { HostPort } from '../../src/android/host';

interface FakeFile {
  bytes: Uint8Array;
  mtimeMs: number;
  addedMs?: number;
}

type Answer = (params: Record<string, unknown>) => unknown;

/** The Android side of the bridge, with files kept in memory. */
export class FakePhone {
  readonly files = new Map<string, FakeFile>();
  readonly calls: { method: string; params: Record<string, unknown> }[] = [];
  /** Answers that a test wants to give itself. */
  readonly answers: Record<string, Answer> = {};
  /** Folders that exist but cannot be read. */
  readonly locked = new Set<string>();
  readonly port: HostPort;

  constructor() {
    this.port = {
      onmessage: null,
      postMessage: (text) => {
        const { id, method, params } = JSON.parse(text) as { id: number; method: string; params: Record<string, unknown> };
        this.calls.push({ method, params });
        queueMicrotask(() => {
          try {
            this.#send({ id, value: (this.answers[method] ?? this.#answer(method))(params) ?? null });
          } catch (error) {
            const { message, code } = error as Error & { code?: string };
            this.#send({ id, error: { message, ...(code && { code }) } });
          }
        });
      },
    };
  }

  /** The parameters of every call of one method. */
  called(method: string): Record<string, unknown>[] {
    return this.calls.filter((call) => call.method === method).map(({ params }) => params);
  }

  put(path: string, contents: Uint8Array | string, { mtimeMs = 1_000, addedMs }: { mtimeMs?: number; addedMs?: number } = {}): void {
    const bytes = typeof contents === 'string' ? new TextEncoder().encode(contents) : contents;
    this.files.set(path, { bytes, mtimeMs, ...(addedMs !== undefined && { addedMs }) });
  }

  text(path: string): string {
    return new TextDecoder().decode(this.#file(path).bytes);
  }

  emit(event: string, value: unknown): void {
    this.#send({ event, value });
  }

  /** What the page gets when it asks for a part of a file. */
  readonly readFile = async (path: string, start: number, end: number): Promise<ArrayBuffer> => {
    const part = this.#file(path).bytes.slice(start, end);
    return part.buffer;
  };

  #send(message: unknown): void {
    this.port.onmessage?.({ data: JSON.stringify(message) });
  }

  #file(path: string): FakeFile {
    const file = this.files.get(path);
    if (!file) throw Object.assign(new Error(`${path} is not there`), { code: 'ENOENT' });
    return file;
  }

  #answer(method: string): Answer {
    const methods: Record<string, Answer> = {
      'fs.list': ({ path }) => this.#list(String(path)),
      'fs.stat': ({ path }) => {
        const { bytes, mtimeMs, addedMs } = this.#file(String(path));
        return { size: bytes.length, mtimeMs, addedMs: addedMs ?? 0 };
      },
      'fs.read': ({ path }) => this.text(String(path)),
      'fs.write': ({ path, text }) => this.put(String(path), String(text)),
      'fs.rename': ({ from, to }) => {
        this.files.set(String(to), this.#file(String(from)));
        this.files.delete(String(from));
      },
      'fs.remove': ({ path }) => void this.files.delete(String(path)),
    };
    return methods[method] ?? (() => null);
  }

  #list(folder: string): unknown[] {
    const inside = [...this.files].filter(([path]) => path.startsWith(`${folder}/`));
    if (inside.length === 0 || this.locked.has(folder)) throw Object.assign(new Error('unreadable'), { code: 'EACCES' });
    const entries = new Map<string, unknown>();
    for (const [path, { bytes, mtimeMs, addedMs }] of inside) {
      const [name = '', ...rest] = path.slice(folder.length + 1).split('/');
      entries.set(
        name,
        rest.length > 0
          ? { name, isFolder: true }
          : { name, isFolder: false, size: bytes.length, mtimeMs, addedMs: addedMs ?? 0 },
      );
    }
    return [...entries.values()];
  }
}
