import { expect, test } from 'vitest';
import { KEPT_PLAYS, withPlay, withSkip } from '@shared/listening';

test('remembers when a song was played and how often it was skipped', () => {
  const once = withPlay(undefined, 1_000);
  expect(once).toEqual({ plays: [1_000], skips: 0 });
  expect(withSkip(withPlay(once, 2_000))).toEqual({ plays: [1_000, 2_000], skips: 1 });
  expect(withSkip(undefined)).toEqual({ plays: [], skips: 1 });
  expect(once).toEqual({ plays: [1_000], skips: 0 });
});

test('keeps only the latest plays, so the file cannot grow without end', () => {
  let song = withPlay(undefined, 0);
  for (let time = 1; time <= KEPT_PLAYS; time += 1) song = withPlay(song, time);
  expect(song.plays).toHaveLength(KEPT_PLAYS);
  expect(song.plays[0]).toBe(1);
  expect(song.plays.at(-1)).toBe(KEPT_PLAYS);
});
