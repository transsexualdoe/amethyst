import { describe, expect, test } from 'vitest';
import { ListenTracker } from '@/lib/listen-tracker';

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
    if (tracker.sample({ key, seconds: second, durationMs, isPlaying: true, now: clock })) plays += 1;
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
    expect(tracker.sample({ key: 'a', seconds: 90, durationMs: 200_000, isPlaying: false, now: clock })).toBe(false);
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
});
