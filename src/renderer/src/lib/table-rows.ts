import type { Track } from '@shared/track';
import { type SortColumn, sortByTrack, type TrackSort } from './sort';

export interface TableRow {
  /** Unique in the table, even if a playlist holds the same song twice. */
  key: string;
  track: Track;
  /** The place in the original list, whatever the table is sorted by. */
  position: number;
}

export function tableRows(tracks: readonly Track[]): TableRow[] {
  const seen = new Map<string, number>();
  return tracks.map((track, position) => {
    const count = (seen.get(track.id) ?? 0) + 1;
    seen.set(track.id, count);
    return { key: count === 1 ? track.id : `${track.id}#${count}`, track, position };
  });
}

/** Without a sort, the list keeps its own order. */
export function sortRows(
  rows: readonly TableRow[],
  sort: TrackSort | null,
  playCount: (track: Track) => number,
): readonly TableRow[] {
  return sort ? sortByTrack(rows, (row) => row.track, sort, playCount) : rows;
}

const NEWEST_OR_MOST_FIRST = new Set<SortColumn>(['plays', 'dateAdded']);

export function nextSort(current: TrackSort | null, column: SortColumn): TrackSort {
  if (current?.column === column) {
    return { column, direction: current.direction === 'ascending' ? 'descending' : 'ascending' };
  }
  return { column, direction: NEWEST_OR_MOST_FIRST.has(column) ? 'descending' : 'ascending' };
}
