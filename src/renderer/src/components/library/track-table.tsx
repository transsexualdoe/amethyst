import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, Ellipsis, Play } from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, type ReactNode, useId, useMemo, useRef, useState } from 'react';
import { playCountKey, type Track } from '@shared/track';
import { trackMenu } from '@/app/menus';
import { useApp, useIsPhone, usePlayer, useUi } from '@/app/stores';
import { TrackList } from '@/components/phone/track-list';
import { useScrollArea } from '@/components/shell/page';
import { Artwork } from '@/components/ui/artwork';
import { Equalizer } from '@/components/ui/feedback';
import { useOffsetIn } from '@/hooks/use-offset';
import { formatClock, formatDate } from '@/lib/format';
import {
  clickRow,
  emptySelection,
  moveSelection,
  reconcileSelection,
  type RowSelection,
  selectAllRows,
} from '@/lib/selection';
import type { SortColumn, TrackSort } from '@/lib/sort';
import { nextSort, sortRows, tableRows } from '@/lib/table-rows';

interface ColumnInfo {
  title: string;
  /** Width and when to hide, as classes shared by the heading and the cells. */
  className: string;
  text: (track: Track, plays: number) => string;
}

const COLUMNS: Record<SortColumn, ColumnInfo> = {
  title: { title: 'Title', className: 'min-w-0 flex-[3.2_1_0]', text: (track) => track.title },
  time: {
    title: 'Time',
    className: 'w-14 shrink-0 text-right tabular-nums',
    text: (track) => (track.durationMs > 0 ? formatClock(track.durationMs) : ''),
  },
  artist: { title: 'Artist', className: 'min-w-0 flex-[2_1_0]', text: (track) => track.artist },
  album: { title: 'Album', className: 'min-w-0 flex-[2.2_1_0] @max-[560px]:hidden', text: (track) => track.album },
  genre: {
    title: 'Genre',
    className: 'min-w-0 flex-[1.1_1_0] @max-[860px]:hidden',
    text: (track) => track.genre ?? '',
  },
  plays: {
    title: 'Plays',
    className: 'w-13 shrink-0 text-right tabular-nums @max-[640px]:hidden',
    text: (_track, plays) => (plays > 0 ? String(plays) : ''),
  },
  dateAdded: {
    title: 'Date Added',
    className: 'w-26 shrink-0 tabular-nums @max-[740px]:hidden',
    text: (track) => formatDate(track.dateAdded),
  },
};

const ROW_HEIGHT = 30;
const HEADING_HEIGHT = 28;
const ROW = 'flex items-center gap-4 pr-3 pl-4';

export interface TrackTableProps {
  label: string;
  tracks: readonly Track[];
  columns: readonly SortColumn[];
  /** Pass both to decide the order from outside. Otherwise the table remembers it. */
  sort?: TrackSort;
  onSort?: (sort: TrackSort) => void;
  initialSort?: TrackSort;
  /** What the first column shows. A list with numbers has an order of its own to return to. */
  numbers?: 'position' | 'track';
  /** Small covers next to the titles, for lists that mix albums. */
  showArtwork?: boolean;
  /** Shows only this many rows. Playing one still goes on through the whole list. */
  limit?: number;
  /** Takes songs out of the list, by their places in `tracks`. */
  onRemove?: (positions: number[]) => void;
}

/** Songs in the way that suits the device. */
export function TrackTable(props: TrackTableProps) {
  return useIsPhone() ? <TrackList {...props} /> : <DenseTable {...props} />;
}

/** The dense list of songs from iTunes. Only the visible rows exist, so it can be any length. */
function DenseTable(props: TrackTableProps) {
  const { label, tracks, columns, onSort, numbers, showArtwork = false, limit, onRemove } = props;
  const app = useApp();
  const openMenu = useUi((state) => state.openMenu);
  const playCounts = usePlayer((state) => state.playCounts);
  const currentKey = usePlayer((state) => (state.current ? playCountKey(state.current.track) : null));
  const isPlaying = usePlayer((state) => state.status === 'playing' || state.status === 'loading');

  const [ownSort, setOwnSort] = useState<TrackSort | null>(props.initialSort ?? null);
  const sort = props.sort ?? ownSort;
  const playsOf = (track: Track) => playCounts[playCountKey(track)] ?? 0;
  const listed = useMemo(() => tableRows(tracks), [tracks]);
  // Counting a play must not move rows around, except where the order is by plays.
  const countsForSorting = sort?.column === 'plays' ? playCounts : null;
  const allRows = useMemo(
    () => sortRows(listed, sort, (track) => countsForSorting?.[playCountKey(track)] ?? 0),
    [listed, sort, countsForSorting],
  );
  const rows = useMemo(() => allRows.slice(0, limit), [allRows, limit]);
  const keys = useMemo(() => rows.map((row) => row.key), [rows]);

  const [stored, setSelection] = useState<RowSelection>(emptySelection);
  const selection = useMemo(() => reconcileSelection(stored, keys), [stored, keys]);

  const area = useScrollArea();
  const body = useRef<HTMLDivElement>(null);
  const offset = useOffsetIn(area, body);
  const tableId = useId();
  const rowId = (key: string) => `${tableId}-${key}`;
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => area,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => keys[index] ?? index,
    scrollMargin: offset,
    scrollPaddingStart: HEADING_HEIGHT,
    overscan: 8,
  });

  const playFrom = (index: number) => {
    void app.player.getState().playTracks(
      allRows.map((row) => row.track),
      { startIndex: index },
    );
  };
  const selectedRows = (from: RowSelection) => rows.filter((row) => from.keys.has(row.key));
  const remove = (from: RowSelection) => onRemove?.(selectedRows(from).map((row) => row.position));

  const sortBy = (column: SortColumn | null) => {
    if (column === null) return setOwnSort(null);
    const next = nextSort(sort, column);
    if (onSort) onSort(next);
    else setOwnSort(next);
  };

  const select = (next: RowSelection) => {
    setSelection(next);
    const index = next.focus === null ? -1 : keys.indexOf(next.focus);
    if (index !== -1) virtualizer.scrollToIndex(index);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { shiftKey } = event;
    if (event.altKey || (event.target as HTMLElement).closest('button')) return;
    if (event.ctrlKey || event.metaKey) {
      if (event.key.toLowerCase() !== 'a') return;
      event.preventDefault();
      setSelection(selectAllRows(keys));
      return;
    }
    const perPage = Math.max(Math.floor((area?.clientHeight ?? 0) / ROW_HEIGHT) - 2, 1);
    const offsets: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: perPage,
      PageUp: -perPage,
      Home: -keys.length,
      End: keys.length,
    };
    const step = offsets[event.key];
    if (step !== undefined) select(moveSelection(selection, keys, step, shiftKey));
    else if (event.key === 'Enter' && selection.focus !== null) playFrom(keys.indexOf(selection.focus));
    else if (event.key === 'Delete' && onRemove && selection.keys.size > 0) remove(selection);
    else return;
    event.preventDefault();
  };

  const showMenu = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    const row = (event.target as Element).closest<HTMLElement>('[data-row]');
    // From the keyboard, the menu belongs to the row the arrow keys are on.
    const key = row?.dataset['row'] ?? selection.focus;
    if (key === null) return;
    const box = row ? null : document.getElementById(rowId(key))?.getBoundingClientRect();
    openRowMenu(key, box ? box.left + 60 : event.clientX, box ? box.bottom : event.clientY);
  };

  const openRowMenu = (key: string, x: number, y: number) => {
    const chosen = selection.keys.has(key) ? selection : clickRow(selection, keys, key, { extend: false, toggle: false });
    setSelection(chosen);
    const chosenRows = selectedRows(chosen);
    openMenu({
      x,
      y,
      items: trackMenu(
        app,
        chosenRows.map(({ track }) => track),
        {
          play: () =>
            chosenRows.length > 1
              ? void app.player.getState().playTracks(chosenRows.map(({ track }) => track))
              : playFrom(keys.indexOf(key)),
          ...(onRemove && { remove: () => remove(chosen) }),
        },
      ),
    });
  };

  return (
    <div
      role="grid"
      aria-label={label}
      aria-rowcount={rows.length + 1}
      aria-multiselectable
      aria-activedescendant={selection.focus === null ? undefined : rowId(selection.focus)}
      tabIndex={0}
      onKeyDown={onKeyDown}
      onContextMenu={showMenu}
      className="group/table @container outline-none"
    >
      <div
        role="row"
        aria-rowindex={1}
        className={`${ROW} sticky top-0 z-10 h-7 border-b border-line bg-canvas/75 text-xs backdrop-blur-xl font-medium text-dim`}
      >
        <div role="columnheader" className="w-8 shrink-0 text-right">
          {numbers === 'position' && !props.sort ? (
            <button type="button" title="Playlist order" onClick={() => sortBy(null)} className="rounded px-1 hover:text-ink">
              #
            </button>
          ) : numbers ? (
            '#'
          ) : (
            <span className="sr-only">Playing</span>
          )}
        </div>
        {columns.map((column) => (
          <ColumnHeading key={column} column={column} sort={sort} onSort={() => sortBy(column)} />
        ))}
        <div role="columnheader" className="w-8 shrink-0">
          <span className="sr-only">Options</span>
        </div>
      </div>

      <div ref={body} role="rowgroup" className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map(({ index, start }) => {
          const row = rows[index];
          if (!row) return null;
          const { key, track } = row;
          const isCurrent = playCountKey(track) === currentKey;
          const isSelected = selection.keys.has(key);
          return (
            <div
              key={key}
              id={rowId(key)}
              role="row"
              data-row={key}
              aria-rowindex={index + 2}
              aria-selected={isSelected}
              aria-current={isCurrent || undefined}
              onMouseDown={(event) => {
                if (event.button !== 0 || (event.target as Element).closest('button')) return;
                setSelection(
                  clickRow(selection, keys, key, {
                    extend: event.shiftKey,
                    toggle: event.ctrlKey || event.metaKey,
                  }),
                );
              }}
              onDoubleClick={() => playFrom(index)}
              className={`${ROW} group/row absolute inset-x-0 h-[30px] ${rowColors(index, isSelected)} ${
                selection.focus === key
                  ? 'group-focus-visible/table:shadow-[inset_0_0_0_1.5px_var(--accent)]'
                  : ''
              }`}
              style={{ transform: `translateY(${start - offset}px)` }}
            >
              <div role="gridcell" className="flex w-8 shrink-0 items-center justify-end text-faint tabular-nums">
                {isCurrent ? (
                  <Equalizer isPlaying={isPlaying} />
                ) : (
                  <>
                    <span className="group-hover/row:hidden">{numberOf(numbers, row)}</span>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={`Play ${track.title}`}
                      onClick={() => playFrom(index)}
                      className="hidden text-ink transition active:scale-90 group-hover/row:block"
                    >
                      <Play size={13} fill="currentColor" aria-hidden />
                    </button>
                  </>
                )}
              </div>
              {columns.map((column) => (
                <Cell key={column} column={column}>
                  {column === 'title' ? (
                    <TitleCell track={track} isCurrent={isCurrent} showArtwork={showArtwork} />
                  ) : (
                    COLUMNS[column].text(track, playsOf(track))
                  )}
                </Cell>
              ))}
              {/* The menu of the right mouse button, where everyone can find it. */}
              <div role="gridcell" className="flex w-8 shrink-0 justify-end">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`More about ${track.title}`}
                  aria-haspopup="menu"
                  onClick={(event) => {
                    const { left, bottom } = event.currentTarget.getBoundingClientRect();
                    openRowMenu(key, left, bottom + 4);
                  }}
                  onDoubleClick={(event) => event.stopPropagation()}
                  className="rounded-md px-1.5 py-1 text-dim transition hover:bg-fill-strong hover:text-ink"
                >
                  <Ellipsis size={16} aria-hidden />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function rowColors(index: number, isSelected: boolean): string {
  if (isSelected) return 'bg-white/14 group-focus-within/table:bg-accent/45';
  return index % 2 === 1 ? 'bg-white/[0.028] hover:bg-white/[0.07]' : 'hover:bg-white/[0.07]';
}

function numberOf(numbers: TrackTableProps['numbers'], row: { track: Track; position: number }): string {
  if (numbers === 'position') return String(row.position + 1);
  return numbers === 'track' ? String(row.track.trackNumber ?? '') : '';
}

interface ColumnHeadingProps {
  column: SortColumn;
  sort: TrackSort | null;
  onSort: () => void;
}

function ColumnHeading({ column, sort, onSort }: ColumnHeadingProps) {
  const { title, className } = COLUMNS[column];
  const direction = sort?.column === column ? sort.direction : undefined;
  const Arrow = direction === 'descending' ? ArrowDown : ArrowUp;
  return (
    <div role="columnheader" aria-sort={direction ?? 'none'} className={className}>
      <button
        type="button"
        onClick={onSort}
        className={`inline-flex max-w-full items-center gap-1 rounded transition hover:text-ink ${direction ? 'text-accent-ink' : ''}`}
      >
        <span className="truncate">{title}</span>
        {direction && <Arrow size={11} strokeWidth={2.5} aria-hidden className="shrink-0" />}
      </button>
    </div>
  );
}

function Cell({ column, children }: { column: SortColumn; children: ReactNode }) {
  return (
    <div role="gridcell" className={`truncate ${COLUMNS[column].className} ${column === 'title' ? '' : 'text-dim'}`}>
      {children}
    </div>
  );
}

function TitleCell({ track, isCurrent, showArtwork }: { track: Track; isCurrent: boolean; showArtwork: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      {showArtwork && <Artwork artwork={track.artwork} size={22} className="size-[22px] rounded-[4px]" />}
      <span className={`truncate ${isCurrent ? 'font-semibold text-accent-ink' : ''}`}>{track.title}</span>
      {track.explicit && (
        <span
          title="Explicit"
          aria-label="Explicit"
          className="flex size-3.5 shrink-0 items-center justify-center rounded-[3px] bg-white/18 text-[9px] font-bold text-ink/80"
        >
          E
        </span>
      )}
    </span>
  );
}
