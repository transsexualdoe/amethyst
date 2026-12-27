import { describe, expect, test } from 'vitest';
import { compareText, sortAlbums, sortTracks } from '@/lib/sort';
import { titles, track } from '../../../support/tracks';

const none = () => 0;

describe('compareText', () => {
  test('ignores case, accents and a leading article, and orders numbers by value', () => {
    const names = ['Zebra', 'the Beacons', 'Élan', 'Track 10', 'A Quiet Room', 'track 2', 'eel'];
    expect([...names].sort(compareText)).toEqual([
      'the Beacons',
      'eel',
      'Élan',
      'A Quiet Room',
      'track 2',
      'Track 10',
      'Zebra',
    ]);
  });

  test('does not strip a name that is only an article', () => {
    expect(['The', 'Sun'].sort(compareText)).toEqual(['Sun', 'The']);
  });
});

describe('sortTracks', () => {
  const list = [
    track('b2', { artist: 'Beacons', album: 'Tide', discNumber: 1, trackNumber: 2, dateAdded: '2025-02-01' }),
    track('a1', { artist: 'Aria', album: 'Zinc', trackNumber: 1, durationMs: 90_000 }),
    track('b10', { artist: 'Beacons', album: 'Tide', discNumber: 1, trackNumber: 10, dateAdded: '2025-02-01' }),
    track('b21', { artist: 'Beacons', album: 'Tide', discNumber: 2, trackNumber: 1, dateAdded: '2025-02-01' }),
    track('b1', { artist: 'Beacons', album: 'Early', trackNumber: 1, dateAdded: '2024-01-01', durationMs: 300_000 }),
  ];

  test('keeps albums together and in track order when sorting by artist', () => {
    expect(titles(sortTracks(list, { column: 'artist', direction: 'ascending' }, none))).toBe('a1 b1 b2 b10 b21');
  });

  test('keeps track order within albums when the direction is reversed', () => {
    expect(titles(sortTracks(list, { column: 'album', direction: 'descending' }, none))).toBe('a1 b2 b10 b21 b1');
  });

  test('sorts by time and by title', () => {
    expect(titles(sortTracks(list, { column: 'time', direction: 'ascending' }, none))).toMatch(/^a1 .* b1$/);
    expect(titles(sortTracks(list, { column: 'title', direction: 'ascending' }, none))).toBe('a1 b1 b2 b10 b21');
  });

  test('puts songs without a date last in both directions', () => {
    const ascending = sortTracks(list, { column: 'dateAdded', direction: 'ascending' }, none);
    const descending = sortTracks(list, { column: 'dateAdded', direction: 'descending' }, none);
    expect(titles(ascending)).toBe('b1 b2 b10 b21 a1');
    expect(titles(descending)).toBe('b2 b10 b21 b1 a1');
  });

  test('sorts by play count', () => {
    const plays = (song: { title: string }) => ({ b10: 7, a1: 3 })[song.title] ?? 0;
    expect(titles(sortTracks(list, { column: 'plays', direction: 'descending' }, plays))).toMatch(/^b10 a1 /);
  });

  test('leaves the original list alone', () => {
    const before = titles(list);
    sortTracks(list, { column: 'title', direction: 'descending' }, none);
    expect(titles(list)).toBe(before);
  });

  test('sorts 20,000 songs without a noticeable wait', () => {
    const many = Array.from({ length: 20_000 }, (_, index) =>
      track(`Song ${(index * 7_919) % 20_000}`, { artist: `Artist ${index % 700}`, album: `Album ${index % 1_900}` }),
    );
    const start = performance.now();
    sortTracks(many, { column: 'artist', direction: 'ascending' }, none);
    expect(performance.now() - start).toBeLessThan(700);
  });
});

test('sortAlbums orders by artist, then by year', () => {
  const album = (title: string, artist: string, releaseDate?: string) => ({
    kind: 'album' as const,
    source: 'library' as const,
    id: title,
    title,
    artist,
    explicit: false,
    ...(releaseDate && { releaseDate }),
  });
  const sorted = sortAlbums([album('Late', 'B', '2020'), album('Only', 'A'), album('Early', 'B', '2001-02-03')], 'artist');
  expect(sorted.map(({ title }) => title)).toEqual(['Only', 'Early', 'Late']);
});
