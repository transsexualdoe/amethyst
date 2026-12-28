import type { ListenEvent } from '@shared/listen-tracker';
import { type ListeningHistory, type SongListening, withPlay, withSkip } from '@shared/listening';
import { listeningHistorySchema } from '../schemas';
import { JsonFile } from './json-file';
import type { PlayCounts } from './library-files';

/** When songs were played and how often they were skipped. It never leaves this PC. */
export class Listening {
  readonly #file: JsonFile<ListeningHistory>;
  readonly #songs: Map<string, SongListening>;

  private constructor(file: JsonFile<ListeningHistory>, history: ListeningHistory) {
    this.#file = file;
    this.#songs = new Map(Object.entries(history));
  }

  static async open(path: string): Promise<Listening> {
    const file = new JsonFile<ListeningHistory>(path, { schema: listeningHistorySchema, fallback: () => ({}) });
    return new Listening(file, await file.read());
  }

  all(): ListeningHistory {
    return Object.fromEntries(this.#songs);
  }

  addPlay(key: string, time: number): Promise<void> {
    return this.#save(key, withPlay(this.#songs.get(key), time));
  }

  addSkip(key: string): Promise<void> {
    return this.#save(key, withSkip(this.#songs.get(key)));
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }

  #save(key: string, song: SongListening): Promise<void> {
    this.#songs.set(key, song);
    return this.#file.write(this.all());
  }
}

/** Counts a song that was played or skipped, and says how often it was played in all. */
export async function countListen(
  { playCounts, listening }: { playCounts: PlayCounts; listening: Listening },
  key: string,
  event: ListenEvent,
): Promise<number> {
  if (event === 'skipped') {
    await listening.addSkip(key);
    return playCounts.of(key);
  }
  const [total] = await Promise.all([playCounts.add(key), listening.addPlay(key, Date.now())]);
  return total;
}
