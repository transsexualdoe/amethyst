import { describe, expect, test } from 'vitest';
import type { Album } from '../../../../src/renderer/src/musickit/collections';
import { groupByDateAdded, recentItems } from '../../../../src/renderer/src/lib/recent';
import { track } from '../../../support/tracks';

const now = new Date(2026, 11, 27, 4, 30);
const groups = (...dates: (Date | undefined)[]) =>
  groupByDateAdded(dates.map((date) => ({ dateAdded: date?.toISOString() })), now).map(({ label, items }) => `${label}: ${items.length}`);

describe('grouping by the day something was added', () => {
  test('goes by days on the calendar, not by hours', () => {
    expect(groups(new Date(2026, 11, 27, 0, 0), new Date(2026, 11, 26, 23, 59), new Date(2026, 11, 26, 0, 0))).toEqual([
      'Today: 1',
      'Yesterday: 2',
    ]);
  });

  test('has wider groups further back, then one for each year', () => {
    expect(
      groups(
        new Date(2026, 11, 25),
        new Date(2026, 11, 24),
        new Date(2026, 11, 20),
        new Date(2026, 10, 27),
        new Date(2026, 8, 27),
        new Date(2026, 5, 27),
        new Date(2025, 11, 27),
        new Date(2025, 11, 26),
        new Date(2024, 0, 1),
        new Date(2019, 2, 5),
        new Date(2019, 2, 4),
      ),
    ).toEqual([
      'Last 3 Days: 2',
      'Last Week: 1',
      'Last Month: 1',
      'Last 3 Months: 1',
      'Last 6 Months: 1',
      'Last Year: 1',
      'Earlier in 2025: 1',
      '2024: 1',
      '2019: 2',
    ]);
  });

  test('goes back to the last day of a shorter month', () => {
    const labelOn = (today: Date, added: Date) => groupByDateAdded([{ dateAdded: added.toISOString() }], today)[0]!.label;
    expect(labelOn(new Date(2026, 2, 31, 12), new Date(2026, 1, 28))).toBe('Last Month');
    expect(labelOn(new Date(2026, 2, 31, 12), new Date(2026, 1, 27))).toBe('Last 3 Months');
    expect(labelOn(new Date(2026, 4, 31, 12), new Date(2026, 1, 28))).toBe('Last 3 Months');
    expect(labelOn(new Date(2026, 7, 31, 12), new Date(2026, 1, 28))).toBe('Last 6 Months');
    expect(labelOn(new Date(2028, 1, 29, 12), new Date(2027, 1, 28))).toBe('Last Year');
    expect(labelOn(new Date(2026, 0, 15, 12), new Date(2025, 11, 15))).toBe('Last Month');
  });

  test('counts a clock that was ahead as today, and puts what has no date last', () => {
    expect(groups(undefined, new Date(2027, 0, 5), new Date(2020, 0, 1))).toEqual(['Today: 1', '2020: 1', 'Unknown Date: 1']);
    expect(groups()).toEqual([]);
  });

  test('has the newest first in each group', () => {
    const [today] = groupByDateAdded(
      [2, 4, 3].map((hour) => ({ hour, dateAdded: new Date(2026, 11, 27, hour).toISOString() })),
      now,
    );
    expect(today!.items.map(({ hour }) => hour)).toEqual([4, 3, 2]);
  });
});

test('shows albums, and files that are on none', () => {
  const album: Album = { kind: 'album', id: 'a', source: 'library', title: 'Album', artist: 'Artist', explicit: false };
  const single = track('Single', { source: 'file' });
  const items = recentItems([album], [
    single,
    track('On album', { source: 'file', libraryAlbumId: 'a' }),
    track('Apple', { source: 'library' }),
  ]);
  expect(items).toEqual([album, single]);
});
