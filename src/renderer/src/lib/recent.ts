import type { Track } from '@shared/track';
import type { Album } from '@/musickit/collections';

export interface DateGroup<T> {
  label: string;
  items: T[];
}

/** Albums, and songs that are on none. */
export function recentItems(albums: readonly Album[], songs: readonly Track[]): (Album | Track)[] {
  return [...albums, ...songs.filter((song) => song.source === 'file' && !song.libraryAlbumId)];
}

/** Sorts things into “Today”, “Yesterday” and so on, newest first. Groups without anything are left out. */
export function groupByDateAdded<T extends { dateAdded?: string }>(items: readonly T[], now: Date): DateGroup<T>[] {
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  /** The same day of an earlier month, or its last day when it is shorter. */
  const monthsAgo = (count: number) => new Date(year, month - count, Math.min(day, new Date(year, month - count + 1, 0).getDate()));
  const yearAgo = monthsAgo(12);
  const spans: [label: string, start: Date][] = [
    ['Today', new Date(year, month, day)],
    ['Yesterday', new Date(year, month, day - 1)],
    ['Last 3 Days', new Date(year, month, day - 3)],
    ['Last Week', new Date(year, month, day - 7)],
    ['Last Month', monthsAgo(1)],
    ['Last 3 Months', monthsAgo(3)],
    ['Last 6 Months', monthsAgo(6)],
    ['Last Year', yearAgo],
  ];
  const labelOf = (time: number) => {
    if (time === UNDATED) return 'Unknown Date';
    const span = spans.find(([, start]) => time >= start.getTime());
    if (span) return span[0];
    const added = new Date(time).getFullYear();
    return added === yearAgo.getFullYear() ? `Earlier in ${added}` : String(added);
  };

  const groups = new Map<string, T[]>();
  const dated = items.map((item) => ({ item, time: timeOf(item.dateAdded) })).sort((a, b) => b.time - a.time);
  for (const { item, time } of dated) {
    const label = labelOf(time);
    const group = groups.get(label);
    if (group) group.push(item);
    else groups.set(label, [item]);
  }
  return [...groups].map(([label, members]) => ({ label, items: members }));
}

/** Before every real date. */
const UNDATED = -Number.MAX_VALUE;

function timeOf(date: string | undefined): number {
  const time = Date.parse(date ?? '');
  return Number.isNaN(time) ? UNDATED : time;
}
