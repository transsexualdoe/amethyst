import type { ListeningHistory } from '@shared/listening';
import type { Track } from '@shared/track';
import { describe, expect, test } from 'vitest';
import { makeMixes, type Mix } from '@shared/mixes/make-mixes';
import { track } from '../../../support/tracks';

const DAY = 86_400_000;
/** A Monday evening, in the time zone of whoever runs this. */
const NOW = new Date(2026, 11, 28, 20, 0);
const daysAgo = (days: number, hour = 20) => new Date(2026, 11, 28 - days, hour, 0).getTime();

const songs = (count: number, name: string, overrides: Partial<Track> = {}) =>
  Array.from({ length: count }, (_, index) => track(`${name} ${index + 1}`, { source: 'file', artist: name, ...overrides }));
const played = (list: readonly Track[], ...plays: number[]): ListeningHistory =>
  Object.fromEntries(list.map(({ id }) => [id, { plays: plays.toSorted((a, b) => a - b), skips: 0 }]));

interface Habits {
  history?: ListeningHistory;
  playCounts?: Record<string, number>;
  now?: Date;
}
const mixesOf = (library: readonly Track[], { history = {}, playCounts = {}, now = NOW }: Habits = {}) =>
  makeMixes(library, { history, playCounts, now });
const find = (mixes: readonly Mix[], title: string) => mixes.find((mix) => mix.title === title);
const names = (mix: Mix | undefined) => mix?.tracks.map(({ title }) => title);

describe('makeMixes', () => {
  test('makes nothing before anything was played', () => {
    expect(mixesOf(songs(50, 'Gull'))).toEqual([]);
  });

  test('On Repeat holds what was played most lately, newest habits first', () => {
    const library = songs(8, 'Gull');
    const mixes = mixesOf(library, {
      history: {
        ...played(library.slice(0, 5), daysAgo(20), daysAgo(21)),
        ...played(library.slice(4, 5), daysAgo(1), daysAgo(2)),
        ...played(library.slice(5, 6), daysAgo(1)),
        ...played(library.slice(6, 7), daysAgo(40), daysAgo(41), daysAgo(42)),
      },
    });
    const onRepeat = names(find(mixes, 'On Repeat'))!;
    expect(onRepeat[0]).toBe('Gull 5');
    expect(onRepeat.toSorted()).toEqual(['Gull 1', 'Gull 2', 'Gull 3', 'Gull 4', 'Gull 5']);
  });

  test('Your Favourites works from the first day, with counts from before dates were kept', () => {
    const library = songs(7, 'Gull');
    const playCounts = Object.fromEntries(library.map(({ id }, index) => [id, index]));
    expect(names(find(mixesOf(library, { playCounts }), 'Your Favourites'))).toEqual([
      'Gull 7', 'Gull 6', 'Gull 5', 'Gull 4', 'Gull 3',
    ]);
  });

  test('is only about the listener’s own files, never about Apple Music', () => {
    const files = songs(6, 'Gull');
    const apple = [...songs(6, 'Lark', { source: 'library' }), ...songs(6, 'Heron', { source: 'catalog' })];
    const history = played([...files, ...apple], daysAgo(1), daysAgo(2));
    const mixes = mixesOf([...files, ...apple], { history });
    expect(mixes.length).toBeGreaterThan(0);
    for (const { tracks } of mixes) expect(tracks.every(({ source }) => source === 'file')).toBe(true);
    expect(mixesOf(apple, { history })).toEqual([]);
  });

  test('Unplayed for You holds unheard songs near the listener’s taste', () => {
    const loved = songs(12, 'Gull', { genre: 'Folk' });
    const nearby = songs(4, 'Heron', { genre: 'folk' });
    const strange = songs(20, 'Anvil', { genre: 'Metal' });
    const history = {
      ...played(loved.slice(0, 2), daysAgo(1), daysAgo(3)),
      [loved[2]!.id]: { plays: [], skips: 1 },
    };
    const unplayed = find(mixesOf([...loved, ...nearby, ...strange], { history }), 'Unplayed for You')!;
    const artists = new Set(unplayed.tracks.map(({ artist }) => artist));
    expect(artists).toEqual(new Set(['Gull', 'Heron']));
    for (const title of ['Gull 1', 'Gull 2', 'Gull 3']) expect(names(unplayed)).not.toContain(title);
  });

  test('Rediscover holds favourites that were not heard for two months', () => {
    const library = songs(12, 'Gull');
    const old = library.slice(0, 5);
    const history = {
      ...played(old, daysAgo(90), daysAgo(91), daysAgo(92)),
      ...played(library.slice(5, 11), daysAgo(90), daysAgo(91), daysAgo(3)),
      ...played(library.slice(11), daysAgo(90)),
    };
    expect(names(find(mixesOf(library, { history }), 'Rediscover'))?.toSorted()).toEqual(old.map(({ title }) => title));
  });

  test('plays without a date only count as long ago once dates were kept for two months', () => {
    const library = songs(6, 'Gull');
    const playCounts = Object.fromEntries(library.slice(0, 5).map(({ id }) => [id, 9]));
    const since = (days: number) => mixesOf(library, { playCounts, history: played(library.slice(5), daysAgo(days)) });
    expect(find(mixesOf(library, { playCounts }), 'Rediscover')).toBeUndefined();
    expect(find(since(10), 'Rediscover')).toBeUndefined();
    expect(find(since(70), 'Rediscover')?.tracks).toHaveLength(5);
  });

  test('knows what is played at this time of day', () => {
    const evening = songs(5, 'Gull');
    const morning = songs(5, 'Lark');
    const history = { ...played(evening, daysAgo(1, 20)), ...played(morning, daysAgo(1, 8)) };
    const library = [...evening, ...morning];
    expect(names(find(mixesOf(library, { history }), 'Your Evenings'))?.toSorted()).toEqual(evening.map(({ title }) => title));
    const early = mixesOf(library, { history, now: new Date(2026, 11, 28, 9, 0) });
    expect(names(find(early, 'Your Mornings'))?.toSorted()).toEqual(morning.map(({ title }) => title));
    expect(find(early, 'Your Evenings')).toBeUndefined();
  });

  test('makes a mix for each of the three favourite genres, however they are written', () => {
    const genres = ['Folk', 'Jazz', 'Metal', 'Pop'].map((genre) => songs(6, genre, { genre }));
    const loose = songs(6, 'Loose');
    genres[0]![5] = { ...genres[0]![5]!, genre: 'folk' };
    const history = {
      ...played(genres[0]!, daysAgo(1), daysAgo(2), daysAgo(3), daysAgo(4)),
      ...played(genres[1]!, daysAgo(1), daysAgo(2), daysAgo(3)),
      ...played(genres[2]!, daysAgo(1), daysAgo(2)),
      ...played(genres[3]!, daysAgo(1)),
      ...played(loose, daysAgo(1), daysAgo(2), daysAgo(3), daysAgo(4), daysAgo(5)),
    };
    const mixes = mixesOf([...genres.flat(), ...loose], { history });
    expect(mixes.map(({ title }) => title).filter((title) => title.endsWith(' Mix'))).toEqual([
      'Folk Mix', 'Jazz Mix', 'Metal Mix',
    ]);
    expect(find(mixes, 'Folk Mix')?.tracks).toHaveLength(6);
  });

  test('Your Top Artists names the artists and leaves out songs that are always skipped', () => {
    const gull = songs(6, 'Gull');
    const lark = songs(6, 'Lark');
    const history = {
      ...played(gull.slice(0, 2), daysAgo(1), daysAgo(2)),
      ...played(lark.slice(0, 1), daysAgo(1)),
      [gull[5]!.id]: { plays: [], skips: 4 },
    };
    const top = find(mixesOf([...gull, ...lark, ...songs(6, 'Anvil')], { history }), 'Your Top Artists')!;
    expect(top.description).toBe('Gull and Lark');
    expect(names(top)).not.toContain('Gull 6');
    expect(top.tracks).toHaveLength(11);
    // The two artists take turns.
    expect(top.tracks[0]!.artist).not.toBe(top.tracks[1]!.artist);
  });

  test('stays the same all day and changes the next', () => {
    const library = songs(200, 'Gull', { genre: 'Folk' }).map((song, index) => ({ ...song, artist: `Artist ${index % 20}` }));
    const history = played(library.slice(0, 20), daysAgo(1));
    const at = (now: Date) => names(find(mixesOf(library, { history, now }), 'Folk Mix'));
    const today = at(NOW)!;
    expect(at(new Date(2026, 11, 28, 23, 0))).toEqual(today);
    expect(at(new Date(2026, 11, 29, 20, 0))).not.toEqual(today);
    expect(new Set(today).size).toBe(today.length);
  });

  test('gives every mix an ID of its own, and every song only once', () => {
    const library = songs(10, 'Gull', { genre: 'Folk' });
    const mixes = mixesOf([...library, ...library], { history: played(library, daysAgo(1), daysAgo(2)) });
    expect(new Set(mixes.map(({ id }) => id)).size).toBe(mixes.length);
    for (const { tracks } of mixes) expect(new Set(tracks.map(({ id }) => id)).size).toBe(tracks.length);
  });

  test('is quick with ten thousand songs', () => {
    const library = songs(10_000, 'Gull', { genre: 'Folk' }).map((song, index) => ({ ...song, artist: `Artist ${index % 500}` }));
    const history = played(library.slice(0, 3_000), ...Array.from({ length: 50 }, (_, index) => NOW.getTime() - index * DAY));
    const started = performance.now();
    mixesOf(library, { history });
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
