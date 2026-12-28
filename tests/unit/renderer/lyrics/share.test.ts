import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { parseLrc } from '@/lyrics/lrc';
import type { Lyrics } from '@/lyrics/model';
import { currentLyrics, LyricsSharer } from '@/lyrics/share';
import type { LyricsResult } from '@/lyrics/source';
import { track } from '../../../support/tracks';

const synced: Lyrics = {
  kind: 'synced',
  lines: [
    { startMs: 1_050, endMs: 4_000, text: 'Paper boats' },
    { startMs: 61_007, endMs: 63_000, text: 'Glass “harbour”' },
  ],
};
const song = track('Glass Harbour', { artist: 'The Paper Lanterns', album: 'Tidewater', durationMs: 201_500 });
const other = track('Low Tide');

function open(answer: (title: string) => Promise<LyricsResult>) {
  const find = vi.fn((wanted: { title: string }, _useLrclib: boolean, _signal: AbortSignal) => answer(wanted.title));
  const publish = vi.fn();
  return { find, publish, sharer: new LyricsSharer({ find, publish }) };
}

describe('currentLyrics', () => {
  test('writes times that read back the same, and marks long breaks', () => {
    const shared = currentLyrics(song, synced);
    expect(shared).toMatchObject({ trackName: 'Glass Harbour', artistName: 'The Paper Lanterns', duration: 201.5 });
    expect(shared.syncedLyrics).toBe('[00:01.050] Paper boats\n[00:04.000]\n[01:01.007] Glass “harbour”');
    expect(parseLrc(shared.syncedLyrics!)?.lines.map(({ startMs, text }) => [startMs, text])).toEqual([
      [1_050, 'Paper boats'],
      [61_007, 'Glass “harbour”'],
    ]);
  });

  test('has no times for plain lyrics', () => {
    const plain: Lyrics = { kind: 'plain', lines: [{ startMs: 0, endMs: 0, text: 'One' }, { startMs: 0, endMs: 0, text: 'Two' }] };
    expect(currentLyrics(song, plain)).toMatchObject({ syncedLyrics: null, plainLyrics: 'One\nTwo' });
  });
});

describe('LyricsSharer', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test('shares the lyrics of the current song, once', async () => {
    const { find, publish, sharer } = open(async () => ({ state: 'found', lyrics: synced, source: 'LRCLIB' }));
    sharer.update(song, true);
    sharer.update(song, true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(find).toHaveBeenCalledTimes(1);
    expect(find.mock.calls[0]![1]).toBe(true);
    expect(publish.mock.calls.map(([value]) => value?.trackName ?? null)).toEqual([null, 'Glass Harbour']);
    sharer.update(undefined, true);
    expect(publish).toHaveBeenLastCalledWith(null);
  });

  test('does not look up a song that is skipped, nor share a late answer', async () => {
    let answer: (result: LyricsResult) => void = () => undefined;
    const { find, publish, sharer } = open(() => new Promise((resolve) => (answer = resolve)));
    sharer.update(song, true);
    await vi.advanceTimersByTimeAsync(500);
    sharer.update(other, true);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(find.mock.calls.map(([wanted]) => wanted.title)).toEqual(['Low Tide']);
    sharer.update(undefined, true);
    answer({ state: 'found', lyrics: synced, source: 'LRCLIB' });
    await vi.advanceTimersByTimeAsync(0);
    expect(publish.mock.calls.every(([value]) => value === null)).toBe(true);
  });

  test('tries a few times when there is no answer', async () => {
    const { find, sharer } = open(async () => ({ state: 'failed' }));
    sharer.update(song, true);
    await vi.advanceTimersByTimeAsync(200_000);
    expect(find).toHaveBeenCalledTimes(3);
  });
});
