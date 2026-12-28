import { type ListeningHistory, type SongListening, withPlay, withSkip } from '@shared/listening';
import type { ListeningBasis } from '@shared/mixes/habits';
import { create } from 'zustand';

export interface ListeningState {
  /** What the mixes on screen are made from. It stands still, so that no list changes while it is looked at. */
  basis: ListeningBasis;

  addPlay(key: string): void;
  addSkip(key: string): void;
  /** Lets the mixes follow everything that was played until now. */
  refresh(playCounts: Record<string, number>): void;
}

interface ListeningOptions {
  initial: ListeningHistory;
  playCounts: Record<string, number>;
}

export function createListeningStore({ initial, playCounts }: ListeningOptions) {
  let history = initial;
  const change = (key: string, next: (song: SongListening | undefined) => SongListening) => {
    const song = Object.hasOwn(history, key) ? history[key] : undefined;
    history = { ...history, [key]: next(song) };
  };

  return create<ListeningState>()((set) => ({
    basis: { history, playCounts, now: new Date() },
    addPlay: (key) => change(key, (song) => withPlay(song, Date.now())),
    addSkip: (key) => change(key, withSkip),
    refresh: (counts) => set({ basis: { history, playCounts: counts, now: new Date() } }),
  }));
}
