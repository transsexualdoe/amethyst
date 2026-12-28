import { create } from 'zustand';
import { ListenTracker } from '@shared/listen-tracker';
import type { PlaybackSnapshot } from '@shared/presence';
import { playCountKey, type Track } from '@shared/track';
import { readPref, writePref } from '@/lib/prefs';
import { PresencePublisher } from '@/lib/presence-publisher';
import type { Station } from '@/musickit/collections';
import { type MusicError, toMusicError } from '@/musickit/errors';
import type { PlayerSnapshot, PlayOptions } from '@/musickit/player';
import type { RepeatMode } from '@/musickit/types';
import type { MusicPlayer } from '@/player/music-player';

export interface PlayerState extends PlayerSnapshot {
  /** Plays counted by this app, by catalogue ID. */
  playCounts: Record<string, number>;

  playTracks(tracks: readonly Track[], options?: PlayOptions): Promise<void>;
  playStation(station: Station): Promise<void>;
  playStationFor(track: Track): Promise<void>;
  toggle(): Promise<void>;
  next(): Promise<void>;
  previous(): Promise<void>;
  jumpTo(key: string): Promise<void>;
  seek(seconds: number): Promise<void>;
  /** Both say how many of the songs were added. */
  playNext(tracks: readonly Track[]): Promise<number>;
  playLater(tracks: readonly Track[]): Promise<number>;
  move(key: string, overKey: string): void;
  removeFromQueue(keys: readonly string[]): void;
  clearUpcoming(): void;
  setShuffle(shuffle: boolean): void;
  cycleRepeat(): void;
  setVolume(volume: number): void;
  setMuted(muted: boolean): void;
  /** Seconds into the song, exact at any moment. */
  currentTime(): number;
}

interface PlayerOptions {
  player: MusicPlayer;
  playCounts: Record<string, number>;
  publish: (snapshot: PlaybackSnapshot | null) => void;
  countPlay: (key: string) => Promise<number>;
  countSkip: (key: string) => void;
  report: (error: MusicError, track: Track | null) => void;
}

const PREF = 'player';
const TICK_MS = 1_000;
const NEXT_REPEAT: Record<RepeatMode, RepeatMode> = { off: 'all', all: 'one', one: 'off' };

export function createPlayerStore({ player, playCounts, publish, countPlay, countSkip, report }: PlayerOptions) {
  const saved = readPref(PREF, { volume: 0.8, muted: false, shuffle: false, repeat: 'off' as RepeatMode });
  player.setVolume(saved.volume);
  player.setMuted(saved.muted);
  player.setShuffle(saved.shuffle);
  player.setRepeat(saved.repeat);

  /** Reports a failure instead of passing it on. */
  const attempt = async <T>(work: Promise<T>): Promise<T | undefined> => {
    try {
      return await work;
    } catch (error) {
      report(toMusicError(error), null);
      return undefined;
    }
  };

  const store = create<PlayerState>()(() => ({
    ...player.snapshot,
    playCounts,

    playTracks: async (tracks, options) => void (await attempt(player.playTracks(tracks, options))),
    playStation: async (station) => void (await attempt(player.playStation(station))),
    playStationFor: async (track) => void (await attempt(player.playStationFor(track))),
    toggle: async () => void (await attempt(player.toggle())),
    next: async () => void (await attempt(player.next())),
    previous: async () => void (await attempt(player.previous())),
    jumpTo: async (key) => void (await attempt(player.jumpTo(key))),
    seek: async (seconds) => void (await attempt(player.seek(seconds))),
    playNext: async (tracks) => (await attempt(player.playNext(tracks))) ?? 0,
    playLater: async (tracks) => (await attempt(player.playLater(tracks))) ?? 0,
    move: (key, overKey) => player.move(key, overKey),
    removeFromQueue: (keys) => player.remove(keys),
    clearUpcoming: () => player.clearUpcoming(),
    setShuffle: (shuffle) => player.setShuffle(shuffle),
    cycleRepeat: () => player.setRepeat(NEXT_REPEAT[player.snapshot.repeat]),
    setVolume: (volume) => player.setVolume(volume),
    setMuted: (muted) => player.setMuted(muted),
    currentTime: () => player.currentTime(),
  }));

  const presence = new PresencePublisher(publish);
  const listening = new ListenTracker();
  let heard: Track | null = null;

  const follow = () => {
    const { snapshot } = player;
    const seconds = player.currentTime();
    const now = Date.now();
    presence.update(snapshot, seconds, now);

    const { current, durationMs, status } = snapshot;
    if (!current) return;
    const isPlaying = status === 'playing';
    const before = heard;
    heard = current.track;
    const event = listening.sample({ key: current.key, seconds, durationMs, isPlaying, now });
    if (event === 'skipped' && before) countSkip(playCountKey(before));
    if (event !== 'played') return;
    const key = playCountKey(current.track);
    countPlay(key)
      .then((total) => store.setState((state) => ({ playCounts: { ...state.playCounts, [key]: total } })))
      .catch(() => undefined);
  };

  player.subscribe((snapshot) => {
    store.setState(snapshot);
    const { volume, muted, shuffle, repeat, mode } = snapshot;
    // Apple's page has a shuffle and repeat of its own, which it remembers itself.
    if (mode === 'web') writePref(PREF, { ...readPref(PREF, saved), volume, muted });
    else writePref(PREF, { volume, muted, shuffle, repeat });
    follow();
  });
  player.onSeek(follow);
  player.onError(report);
  setInterval(follow, TICK_MS);

  return store;
}
