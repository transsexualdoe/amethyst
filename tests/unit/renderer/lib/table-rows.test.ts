import { describe, expect, test } from 'vitest';
import { nextSort, sortRows, tableRows } from '@/lib/table-rows';
import { track } from '../../../support/tracks';

const twice = track('Paper Lanterns', { artist: 'The Beacons' });
const playlist = [twice, track('Harbour', { artist: 'Ada Quill' }), twice];

describe('table rows', () => {
  test('tells apart a song that is listed twice', () => {
    const keys = tableRows(playlist).map((row) => row.key);
    expect(new Set(keys).size).toBe(3);
  });

  test('keeps the keys of the other rows when one is removed', () => {
    const before = tableRows(playlist);
    const after = tableRows(playlist.toSpliced(0, 1));
    expect(before.map((row) => row.key)).toEqual(expect.arrayContaining(after.map((row) => row.key)));
  });

  test('remembers each row’s place in the list after sorting', () => {
    const sorted = sortRows(tableRows(playlist), { column: 'artist', direction: 'ascending' }, () => 0);
    expect(sorted.map((row) => row.track.title)).toEqual(['Harbour', 'Paper Lanterns', 'Paper Lanterns']);
    expect(sorted.map((row) => row.position)).toEqual([1, 0, 2]);
  });

  test('leaves the list in its own order without a sort', () => {
    const rows = tableRows(playlist);
    expect(sortRows(rows, null, () => 0)).toEqual(rows);
  });
});

describe('clicking a column heading', () => {
  test('sorts names from A to Z, and dates and plays from the top', () => {
    expect(nextSort(null, 'title')).toEqual({ column: 'title', direction: 'ascending' });
    expect(nextSort(null, 'plays')).toEqual({ column: 'plays', direction: 'descending' });
    expect(nextSort(null, 'dateAdded')).toEqual({ column: 'dateAdded', direction: 'descending' });
  });

  test('turns the order around the second time', () => {
    const first = nextSort(null, 'time');
    expect(nextSort(first, 'time')).toEqual({ column: 'time', direction: 'descending' });
    expect(nextSort(nextSort(first, 'time'), 'time')).toEqual(first);
  });
});
