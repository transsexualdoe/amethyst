import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PlaybackSnapshot } from '@shared/presence';
import type { MusicError } from '@/musickit/errors';
import { PlayerController } from '@/musickit/player';
import { createPlayerStore } from '@/stores/player';
import { fakeMusicKit, FakeMusicKitInstance } from '../../../support/fake-musickit';
import { track } from '../../../support/tracks';

function open() {
  const instance = new FakeMusicKitInstance();
  instance.isAuthorized = true;
  const player = new PlayerController();
  const published: (PlaybackSnapshot | null)[] = [];
  const reported: MusicError[] = [];
  const counts: Record<string, number> = { 'cat-1': 4 };
  const skipped: string[] = [];
  const store = createPlayerStore({
    player,
    playCounts: counts,
    publish: (snapshot) => published.push(snapshot),
    countPlay: async (key) => (counts[key] ?? 0) + 1,
    countSkip: (key) => skipped.push(key),
    report: (error) => reported.push(error),
  });
  player.attach(instance, fakeMusicKit(instance));
  return { instance, player, store, published, reported, skipped };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
});
afterEach(() => void vi.useRealTimers());

/** Lets time pass while the fake song plays along. */
async function listen(instance: FakeMusicKitInstance, seconds: number) {
  for (let second = 0; second < seconds; second += 1) {
    instance.currentPlaybackTime += 1;
    await vi.advanceTimersByTimeAsync(1_000);
  }
}

describe('player store', () => {
  test('mirrors the player and tells Discord', async () => {
    const { store, published } = open();
    void store.getState().playTracks([track('Glass Harbour')]);
    await vi.advanceTimersByTimeAsync(100);
    expect(store.getState()).toMatchObject({ status: 'playing', current: { track: { title: 'Glass Harbour' } } });
    expect(published.at(-1)).toMatchObject({ title: 'Glass Harbour', isPlaying: true });
    void store.getState().toggle();
    await vi.advanceTimersByTimeAsync(100);
    expect(published.at(-1)).toMatchObject({ isPlaying: false });
  });

  test('adds to the play count after half of a song', async () => {
    const { instance, store } = open();
    void store.getState().playTracks([track('Glass Harbour', { catalogId: 'cat-1', durationMs: 60_000 })]);
    await vi.advanceTimersByTimeAsync(100);
    instance.currentPlaybackDuration = 60;
    await listen(instance, 25);
    expect(store.getState().playCounts['cat-1']).toBe(4);
    await listen(instance, 10);
    expect(store.getState().playCounts['cat-1']).toBe(5);
  });

  test('notes which song was skipped, not the one that follows', async () => {
    const { instance, store, skipped } = open();
    const songs = [track('Glass Harbour', { catalogId: 'cat-1' }), track('Slow Tide', { catalogId: 'cat-2' })];
    void store.getState().playTracks(songs);
    await vi.advanceTimersByTimeAsync(100);
    instance.currentPlaybackDuration = 200;
    await listen(instance, 5);
    expect(skipped).toEqual([]);
    void store.getState().next();
    await vi.advanceTimersByTimeAsync(100);
    expect(store.getState().current?.track.title).toBe('Slow Tide');
    expect(skipped).toEqual(['cat-1']);
  });

  test('reports problems instead of throwing them at the button that was clicked', async () => {
    const { instance, store, reported } = open();
    instance.failure = Object.assign(new Error('no'), { reason: 'CONTENT_UNAVAILABLE' });
    const click = store.getState().playTracks([track('Glass Harbour')]);
    await vi.advanceTimersByTimeAsync(100);
    await expect(click).resolves.toBeUndefined();
    expect(reported.map(({ code }) => code)).toEqual(['unavailable']);
  });

  test('remembers volume, shuffle and repeat for next time', () => {
    const first = open();
    first.store.getState().setVolume(0.3);
    first.store.getState().setMuted(true);
    first.store.getState().setShuffle(true);
    first.store.getState().cycleRepeat();
    const second = open();
    expect(second.store.getState()).toMatchObject({ volume: 0.3, muted: true, shuffle: true, repeat: 'all' });
    expect(second.instance.volume).toBe(0);
  });

  test('repeat goes from off to all to one and back', () => {
    const { store } = open();
    const seen = [1, 2, 3].map(() => {
      store.getState().cycleRepeat();
      return store.getState().repeat;
    });
    expect(seen).toEqual(['all', 'one', 'off']);
  });
});
