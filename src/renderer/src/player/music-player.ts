import type { Track } from '@shared/track';
import type { Station } from '@/musickit/collections';
import type { MusicError } from '@/musickit/errors';
import type { PlayerSnapshot, PlayOptions } from '@/musickit/player';
import type { RepeatMode } from '@/musickit/types';

/** Something that plays music and says what it is doing. */
export interface PlaybackEngine {
  readonly snapshot: PlayerSnapshot;
  subscribe(listener: (snapshot: PlayerSnapshot) => void): () => void;
  onSeek(listener: (seconds: number) => void): () => void;
  /** Seconds into the song, exact at any moment. */
  currentTime(): number;

  toggle(): Promise<void>;
  pause(): Promise<void>;
  /** Makes way for another engine. */
  stop(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  seek(seconds: number): Promise<void>;
  setShuffle(shuffle: boolean): void;
  setRepeat(repeat: RepeatMode): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
}

/** An engine with a queue the app fills itself. */
export interface MusicPlayer extends PlaybackEngine {
  onError(listener: (error: MusicError, track: Track | null) => void): () => void;
  playTracks(tracks: readonly Track[], options?: PlayOptions): Promise<void>;
  playStation(station: Station): Promise<void>;
  playStationFor(track: Track): Promise<void>;
  jumpTo(key: string): Promise<void>;
  /** Both say how many of the songs were added. */
  playNext(tracks: readonly Track[]): Promise<number>;
  playLater(tracks: readonly Track[]): Promise<number>;
  move(key: string, overKey: string): void;
  remove(keys: readonly string[]): void;
  clearUpcoming(): void;
}
