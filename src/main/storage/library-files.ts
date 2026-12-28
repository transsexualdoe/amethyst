import type { CurrentLyrics } from '@shared/current-lyrics';
import type { Tempo } from '@shared/haptics';
import type { LocalPlaylist } from '@shared/local-playlists';
import { z } from 'zod';
import { currentLyricsSchema, localPlaylistsSchema, tempoSchema } from '../schemas';
import { JsonFile } from './json-file';

export function openLocalPlaylists(path: string): JsonFile<LocalPlaylist[]> {
  return new JsonFile<LocalPlaylist[]>(path, { schema: localPlaylistsSchema, fallback: () => [] });
}

/** Where other programs on this PC find the lyrics of the current song. */
export function openCurrentLyrics(path: string): JsonFile<CurrentLyrics | null> {
  return new JsonFile<CurrentLyrics | null>(path, { schema: currentLyricsSchema, fallback: () => null });
}

/** How often each song was played in this app, for the “Plays” column. */
export class PlayCounts {
  readonly #file: JsonFile<Record<string, number>>;
  readonly #counts: Map<string, number>;

  private constructor(file: JsonFile<Record<string, number>>, counts: Record<string, number>) {
    this.#file = file;
    this.#counts = new Map(Object.entries(counts));
  }

  static async open(path: string): Promise<PlayCounts> {
    const file = new JsonFile<Record<string, number>>(path, {
      schema: z.record(z.string(), z.number().int().nonnegative()),
      fallback: () => ({}),
    });
    return new PlayCounts(file, await file.read());
  }

  all(): Record<string, number> {
    return Object.fromEntries(this.#counts);
  }

  of(key: string): number {
    return this.#counts.get(key) ?? 0;
  }

  async add(key: string): Promise<number> {
    const total = this.of(key) + 1;
    this.#counts.set(key, total);
    await this.#file.write(this.all());
    return total;
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }
}

/** The tempos the user tapped, by song. */
export class Tempos {
  readonly #file: JsonFile<Record<string, Tempo>>;
  readonly #tempos: Map<string, Tempo>;

  private constructor(file: JsonFile<Record<string, Tempo>>, tempos: Record<string, Tempo>) {
    this.#file = file;
    this.#tempos = new Map(Object.entries(tempos));
  }

  static async open(path: string): Promise<Tempos> {
    const file = new JsonFile<Record<string, Tempo>>(path, {
      schema: z.record(z.string(), tempoSchema),
      fallback: () => ({}),
    });
    return new Tempos(file, await file.read());
  }

  all(): Record<string, Tempo> {
    return Object.fromEntries(this.#tempos);
  }

  /** Saves a tempo, or forgets it with `null`. */
  async save(key: string, tempo: Tempo | null): Promise<void> {
    if (tempo) this.#tempos.set(key, tempo);
    else this.#tempos.delete(key);
    await this.#file.write(this.all());
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }
}
