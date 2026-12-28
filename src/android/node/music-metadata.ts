import type { IAudioMetadata, IOptions } from 'music-metadata-core';
import { parseBlob } from 'music-metadata-core';
import { device } from '../device';
import { stat } from './fs-promises';

export type { IAudioMetadata } from 'music-metadata-core';

/** Tags are read in many small steps, and each question to Android takes a moment. */
const BLOCK = 64 * 1_024;

/** `parseFile` of `music-metadata`, which only exists for Node.js. Reads no more than it needs. */
export async function parseFile(path: string, options?: IOptions): Promise<IAudioMetadata> {
  const { size } = await stat(path);
  return parseBlob(new FileOnPhone(path, size) as unknown as Blob, options);
}

/** The part of a `Blob` that the parser uses. */
class FileOnPhone {
  readonly type = '';
  readonly #path: string;
  readonly size: number;
  /** The parser goes forward most of the time, so only the last block is kept. */
  #block: { start: number; bytes: ArrayBuffer } | undefined;

  constructor(path: string, size: number) {
    this.#path = path;
    this.size = size;
  }

  slice(start: number, end: number) {
    return { arrayBuffer: () => this.#read(start, Math.min(end, this.size)) };
  }

  async #read(start: number, end: number): Promise<ArrayBuffer> {
    const known = this.#block;
    if (known && start >= known.start && end <= known.start + known.bytes.byteLength) {
      return known.bytes.slice(start - known.start, end - known.start);
    }
    const bytes = await device().readFile(this.#path, start, Math.min(Math.max(end, start + BLOCK), this.size));
    this.#block = { start, bytes };
    return bytes.slice(0, end - start);
  }
}
