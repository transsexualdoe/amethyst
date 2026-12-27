import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname, extname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { z } from 'zod';

interface JsonFileOptions<T> {
  schema: z.ZodType<T>;
  /** Used when the file does not exist yet, or was damaged. */
  fallback: () => T;
}

/**
 * A JSON file that survives crashes and power cuts. Each write goes to a
 * temporary file that then replaces the real one, so the file on disk is always
 * complete. A file that cannot be understood is set aside, never overwritten.
 */
export class JsonFile<T> {
  readonly path: string;
  readonly #options: JsonFileOptions<T>;
  #next: { value: T } | undefined;
  #writing: Promise<void> | undefined;

  constructor(path: string, options: JsonFileOptions<T>) {
    this.path = path;
    this.#options = options;
  }

  async read(): Promise<T> {
    let contents: string;
    try {
      contents = await readFile(this.path, 'utf8');
    } catch (error) {
      if (isErrorCode(error, 'ENOENT')) return this.#options.fallback();
      throw error;
    }

    const parsed = this.#options.schema.safeParse(parseJson(contents));
    if (parsed.success) return parsed.data;

    await this.#setAside();
    return this.#options.fallback();
  }

  /** Resolves once this value, or a newer one, is safely on disk. */
  write(value: T): Promise<void> {
    this.#next = { value };
    this.#writing ??= this.#writeAll();
    return this.#writing;
  }

  /** Waits for writes that are still under way, for use when quitting. */
  async settled(): Promise<void> {
    await this.#writing;
  }

  async #writeAll(): Promise<void> {
    try {
      while (this.#next) {
        const { value } = this.#next;
        this.#next = undefined;
        try {
          await writeAtomically(this.path, value);
        } catch (error) {
          // A newer value that is waiting makes up for it.
          if (!this.#next) throw error;
        }
      }
    } finally {
      this.#writing = undefined;
    }
  }

  async #setAside(): Promise<void> {
    const extension = extname(this.path);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = `${this.path.slice(0, -extension.length)}.damaged-${stamp}${extension}`;
    await rename(this.path, target);
    console.warn(`Could not understand ${this.path}. It was kept as ${target}.`);
  }
}

async function writeAtomically(path: string, value: unknown): Promise<void> {
  const contents = JSON.stringify(value, null, 2);
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.tmp`;
  try {
    const handle = await open(temporary, 'w');
    try {
      await handle.writeFile(contents, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await replaceFile(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

/** Virus scanners on Windows can hold a file for a moment, so try again. */
export async function replaceFile(from: string, to: string): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rename(from, to);
      return;
    } catch (error) {
      const locked = isErrorCode(error, 'EPERM') || isErrorCode(error, 'EBUSY') || isErrorCode(error, 'EACCES');
      if (!locked || attempt === 5) throw error;
      await sleep(attempt * 40);
    }
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function isErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}
