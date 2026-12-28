import { describe, expect, test } from 'vitest';
import { ListenTracker } from '@shared/listen-tracker';

let clock = 0;

/** Feeds the tracker regular readings while a song plays. */
function listen(
  tracker: ListenTracker,
  key: string,
  from: number,
  to: number,
  durationMs: number,
  everySeconds = 1,
): number {
  let plays = 0;
  for (let second = from; second <= to; second += everySeconds) {
    clock += everySeconds * 1_000;
    if (tracker.sample({ key, seconds: second, durationMs, isPlaying: true, now: clock }) === 'played') plays += 1;
  }
  return plays;
}

describe('ListenTracker', () => {
  test('counts a song once, after half of it has been heard', () => {
    const tracker = new ListenTracker();
    expect(listen(tracker, 'a', 0, 99, 200_000)).toBe(0);
    expect(listen(tracker, 'a', 100, 200, 200_000)).toBe(1);
  });

  test('counts a very long song after four minutes', () => {
    expect(listen(new ListenTracker(), 'a', 0, 241, 3_600_000)).toBe(1);
  });

  test('does not count skipping ahead as listening', () => {
    const tracker = new ListenTracker();
    expect(listen(tracker, 'a', 0, 5, 200_000)).toBe(0);
    expect(listen(tracker, 'a', 190, 200, 200_000)).toBe(0);
  });

  test('still counts when readings are rare, as they are for a minimised window', () => {
    expect(listen(new ListenTracker(), 'a', 0, 180, 200_000, 60)).toBe(1);
  });

  test('ignores time while paused', () => {
    const tracker = new ListenTracker();
    listen(tracker, 'a', 0, 90, 200_000);
    clock += 600_000;
    expect(tracker.sample({ key: 'a', seconds: 90, durationMs: 200_000, isPlaying: false, now: clock })).toBeNull();
    expect(listen(tracker, 'a', 90, 95, 200_000)).toBe(0);
    expect(listen(tracker, 'a', 95, 105, 200_000)).toBe(1);
  });

  test('counts again when a repeated song starts over', () => {
    const tracker = new ListenTracker();
    expect(listen(tracker, 'a', 0, 199, 200_000)).toBe(1);
    expect(listen(tracker, 'a', 0, 199, 200_000)).toBe(1);
  });

  test('does not count twice when the listener goes back a little after it was counted', () => {
    const tracker = new ListenTracker();
    expect(listen(tracker, 'a', 0, 150, 200_000)).toBe(1);
    expect(listen(tracker, 'a', 60, 199, 200_000)).toBe(0);
  });

  test('never counts live radio, which has no length', () => {
    expect(listen(new ListenTracker(), 'a', 0, 600, 0)).toBe(0);
  });

  describe('skipping', () => {
    /** Starts another song, and says what that means for the one before it. */
    const startNext = (tracker: ListenTracker, key = 'b') => {
      clock += 1_000;
      return tracker.sample({ key, seconds: 0, durationMs: 200_000, isPlaying: true, now: clock });
    };

    test('moving on within the first seconds is a skip', () => {
      const tracker = new ListenTracker();
      listen(tracker, 'a', 0, 10, 200_000);
      expect(startNext(tracker)).toBe('skipped');
      expect(startNext(tracker, 'c')).toBe('skipped');
    });

    test('moving on after half a minute is not', () => {
      const tracker = new ListenTracker();
      listen(tracker, 'a', 0, 31, 200_000);
      expect(startNext(tracker)).toBeNull();
    });

    test('jumping to the end of a song is not', () => {
      const tracker = new ListenTracker();
      listen(tracker, 'a', 0, 2, 200_000);
      listen(tracker, 'a', 190, 200, 200_000);
      expect(startNext(tracker)).toBeNull();
    });

    test('a song that counted, never started or has no length is not', () => {
      const counted = new ListenTracker();
      listen(counted, 'a', 0, 11, 20_000);
      listen(counted, 'a', 3, 4, 20_000);
      expect(startNext(counted)).toBeNull();

      const silent = new ListenTracker();
      silent.sample({ key: 'a', seconds: 0, durationMs: 200_000, isPlaying: false, now: clock });
      expect(startNext(silent)).toBeNull();

      const radio = new ListenTracker();
      listen(radio, 'a', 0, 5, 0);
      expect(startNext(radio)).toBeNull();
    });

    test('starting the same song again is not', () => {
      const tracker = new ListenTracker();
      listen(tracker, 'a', 0, 10, 200_000);
      expect(startNext(tracker, 'a')).toBeNull();
    });
  });
});
