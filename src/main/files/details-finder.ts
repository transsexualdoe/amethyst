import type { Track } from '@shared/track';
import { type Candidate, findDetails, searchTerms, tidied } from './details';
import type { MusicFiles } from './music-files';
import type { SoundCloudSong } from './soundcloud';

interface DetailsFinderOptions {
  files: MusicFiles;
  /** Asks Apple for songs. */
  search: (term: string) => Promise<Candidate[]>;
  /** Asks SoundCloud for the song with a number. */
  findUpload: (id: string) => Promise<SoundCloudSong | null>;
  /** Asks MusicBrainz for the address of a cover. */
  findCover: (track: Track) => Promise<string | null>;
  wait?: (milliseconds: number) => Promise<void>;
}

/** Apple allows about 20 questions a minute. */
const APPLE_PAUSE_MS = 3_200;
/** SoundCloud names no limit, so this is only to be polite. */
const SOUNDCLOUD_PAUSE_MS = 400;
/** MusicBrainz allows one question a second. */
const MUSICBRAINZ_PAUSE_MS = 1_200;
/** It is often busy for a moment. */
const MUSICBRAINZ_RETRY_MS = 4_000;
const FIRST_RETRY_MS = 30_000;
const LAST_RETRY_MS = 30 * 60_000;
const MAX_REMEMBERED = 50;

/** Goes through the songs that lack details, and looks for them at SoundCloud, Apple and MusicBrainz. */
export class DetailsFinder {
  readonly #files: MusicFiles;
  readonly #options: DetailsFinderOptions;
  readonly #wait: (milliseconds: number) => Promise<void>;
  #isOn = false;
  /** Each service has its own, so that one goes on when the other cannot be reached. */
  readonly #working = new Set<() => Promise<boolean>>();
  /** Answers of a moment ago: all songs of an album ask the same. */
  readonly #answers = new Map<string, Candidate[]>();

  constructor(options: DetailsFinderOptions) {
    this.#files = options.files;
    this.#options = options;
    this.#wait = options.wait ?? pause;
  }

  /** Turning this off keeps what was found so far. */
  configure({ enabled }: { enabled: boolean }): void {
    // Every change of the settings comes by here.
    if (enabled === this.#isOn) return;
    this.#isOn = enabled;
    this.#files.setLookingUp(enabled);
    this.wake();
  }

  /** Call this when there may be new songs. */
  wake(): void {
    void this.#work(this.#askSoundCloud);
    void this.#work(this.#askApple);
    void this.#work(this.#askMusicBrainz, MUSICBRAINZ_RETRY_MS);
  }

  dispose(): void {
    this.#isOn = false;
  }

  /** Looks up songs one at a time, until `next` says that there are no more. */
  async #work(next: () => Promise<boolean>, firstRetryMs = FIRST_RETRY_MS): Promise<void> {
    if (!this.#isOn || this.#working.has(next)) return;
    this.#working.add(next);
    let retryMs = firstRetryMs;
    let hasAsked = false;
    while (this.#isOn) {
      try {
        if (!(await next())) break;
        hasAsked = true;
        retryMs = firstRetryMs;
      } catch {
        // Offline, or the service has had enough for now.
        await this.#wait(retryMs);
        retryMs = Math.min(retryMs * 2, LAST_RETRY_MS);
      }
    }
    this.#working.delete(next);
    // The answers of one service decide what the next one is asked.
    if (hasAsked) this.wake();
  }

  readonly #askSoundCloud = async (): Promise<boolean> => {
    const song = this.#files.nextUpload();
    if (!song) return false;
    this.#files.saveUpload(song, await this.#options.findUpload(song.uploadId));
    await this.#wait(SOUNDCLOUD_PAUSE_MS);
    return true;
  };

  readonly #askApple = async (): Promise<boolean> => {
    const song = this.#files.nextToLookUp();
    if (!song) {
      this.#answers.clear();
      return false;
    }
    const track = tidied(song.track);
    let details = null;
    for (const term of new Set(searchTerms(track, song.path))) {
      const hits = await this.#search(term);
      details = findDetails(track, song.path, hits);
      if (details || !this.#isOn) break;
    }
    // Without an answer to every question, the song waits for the next time.
    if (details || this.#isOn) this.#files.saveDetails(song, details);
    return true;
  };

  readonly #askMusicBrainz = async (): Promise<boolean> => {
    const song = this.#files.nextWithoutCover();
    if (!song) return false;
    this.#files.saveCover(song, await this.#options.findCover(tidied(song.track)));
    await this.#wait(MUSICBRAINZ_PAUSE_MS);
    return true;
  };

  async #search(term: string): Promise<Candidate[]> {
    const known = this.#answers.get(term);
    if (known) return known;
    const hits = await this.#options.search(term);
    this.#answers.set(term, hits);
    if (this.#answers.size > MAX_REMEMBERED) this.#answers.delete(this.#answers.keys().next().value!);
    await this.#wait(APPLE_PAUSE_MS);
    return hits;
  }
}

function pause(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
