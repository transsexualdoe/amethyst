import { playCountKey, type Track } from '@shared/track';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Ellipsis } from 'lucide-react';
import { memo, type MouseEvent, useMemo, useRef } from 'react';
import { trackMenu } from '@/app/menus';
import { useApp, usePlayer, useUi } from '@/app/stores';
import type { TrackTableProps } from '@/components/library/track-table';
import { useScrollArea } from '@/components/shell/page';
import { Artwork } from '@/components/ui/artwork';
import { Equalizer } from '@/components/ui/feedback';
import { useOffsetIn } from '@/hooks/use-offset';
import { formatClock } from '@/lib/format';
import { sortRows, type TableRow, tableRows } from '@/lib/table-rows';

const ROW_HEIGHT = 62;

/** The song table for fingers: a tap plays, and holding a row or its dots opens the menu. */
export function TrackList({ label, tracks, sort, initialSort, numbers, showArtwork = false, limit, onRemove }: TrackTableProps) {
  const app = useApp();
  const openMenu = useUi((state) => state.openMenu);
  const playCounts = usePlayer((state) => state.playCounts);
  const currentKey = usePlayer((state) => (state.current ? playCountKey(state.current.track) : null));
  const isPlaying = usePlayer((state) => state.status === 'playing' || state.status === 'loading');

  const order = sort ?? initialSort ?? null;
  const countsForSorting = order?.column === 'plays' ? playCounts : null;
  const allRows = useMemo(
    () => sortRows(tableRows(tracks), order, (track) => countsForSorting?.[playCountKey(track)] ?? 0),
    [tracks, order, countsForSorting],
  );
  const rows = useMemo(() => allRows.slice(0, limit), [allRows, limit]);

  const area = useScrollArea();
  const body = useRef<HTMLDivElement>(null);
  const offset = useOffsetIn(area, body);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => area,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => rows[index]?.key ?? index,
    scrollMargin: offset,
    overscan: 8,
  });

  const playFrom = (index: number) => {
    void app.player.getState().playTracks(
      allRows.map((row) => row.track),
      { startIndex: index },
    );
  };
  const showMenu = (index: number, { track, position }: TableRow) =>
    openMenu({
      x: 0,
      y: 0,
      items: trackMenu(app, [track], {
        play: () => playFrom(index),
        ...(onRemove && { remove: () => onRemove([position]) }),
      }),
    });

  return (
    <div ref={body} role="list" aria-label={label} className="relative" style={{ height: virtualizer.getTotalSize() }}>
      {virtualizer.getVirtualItems().map(({ index, start }) => {
        const row = rows[index];
        if (!row) return null;
        const { key, track, position } = row;
        const isCurrent = playCountKey(track) === currentKey;
        const number = numbers === 'track' ? track.trackNumber : numbers === 'position' && !showArtwork ? position + 1 : undefined;
        return (
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the dots open the same menu
          <div
            key={key}
            role="listitem"
            aria-current={isCurrent || undefined}
            className="absolute inset-x-0 flex h-[62px] items-center pr-1"
            style={{ transform: `translateY(${start - offset}px)` }}
            onContextMenu={(event: MouseEvent) => {
              event.preventDefault();
              showMenu(index, row);
            }}
          >
            <button
              type="button"
              aria-label={`Play ${track.title} by ${track.artist}`}
              onClick={() => playFrom(index)}
              className="flex h-full min-w-0 flex-1 items-center gap-3 pl-4 text-left active:bg-fill"
            >
              {showArtwork ? (
                <Artwork artwork={track.artwork} size={46} className="size-11.5 rounded-lg" />
              ) : (
                <span className="w-7 shrink-0 text-center text-faint tabular-nums">{number}</span>
              )}
              <Text track={track} isCurrent={isCurrent} />
              {isCurrent && <Equalizer isPlaying={isPlaying} />}
            </button>
            <button
              type="button"
              aria-label={`More about ${track.title}`}
              aria-haspopup="menu"
              onClick={() => showMenu(index, row)}
              className="flex size-12 shrink-0 items-center justify-center rounded-full text-faint active:bg-fill"
            >
              <Ellipsis size={20} aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}

const Text = memo(function Text({ track, isCurrent }: { track: Track; isCurrent: boolean }) {
  const detail = [track.artist, track.durationMs > 0 ? formatClock(track.durationMs) : ''].filter(Boolean).join(' · ');
  return (
    <span className="min-w-0 flex-1">
      <span className={`block truncate ${isCurrent ? 'font-semibold text-accent-ink' : 'font-medium'}`}>{track.title}</span>
      <span className="block truncate text-sm text-dim">{detail}</span>
    </span>
  );
});
