import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  type Modifier,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual';
import { Globe, GripVertical, ListMusic, RadioTower, X } from 'lucide-react';
import { type CSSProperties, type KeyboardEvent, type MouseEvent, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trackMenu } from '@/app/menus';
import { useApp, useIsPhone, usePlayer, useUi } from '@/app/stores';
import { Artwork } from '@/components/ui/artwork';
import { Button, IconButton } from '@/components/ui/buttons';
import { EmptyState, Equalizer } from '@/components/ui/feedback';
import { formatClock, formatCount } from '@/lib/format';
import type { QueueEntry } from '@/musickit/player';

const ROW_HEIGHT = 50;
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/** What is playing and what comes next. Rows can be dragged into another order. */
export function QueuePanel() {
  const mode = usePlayer((state) => state.mode);
  const stationTitle = usePlayer((state) => state.stationTitle);
  const current = usePlayer((state) => state.current);
  const entries = usePlayer((state) => state.entries);
  const position = usePlayer((state) => state.position);
  const status = usePlayer((state) => state.status);
  const clearUpcoming = usePlayer((state) => state.clearUpcoming);
  const navigate = useUi((state) => state.navigate);
  const isPhone = useIsPhone();
  const upcoming = useMemo(() => entries.slice(position + 1), [entries, position]);

  if (!current) {
    return (
      <EmptyState icon={ListMusic} title="Nothing is playing">
        Songs you play, or add with “Play Next” and “Play Last”, are listed here.
      </EmptyState>
    );
  }

  return (
    <div className="flex h-full w-full flex-col">
      <div className="mx-3 mb-2 flex items-center gap-3 rounded-xl bg-fill p-2">
        <Artwork artwork={current.track.artwork} size={44} className="size-11 rounded-md" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{current.track.title}</p>
          <p className="truncate text-xs text-dim">{current.track.artist}</p>
        </div>
        <span className="pr-2">
          <Equalizer isPlaying={status === 'playing'} />
        </span>
      </div>

      {mode === 'web' ? (
        <EmptyState
          icon={Globe}
          title="Playing in Apple Music"
          action={<Button onClick={() => navigate({ view: 'web' })}>Show Apple Music</Button>}
        >
          Apple’s page keeps its own list of what comes next. It is at the right end of the player there.
        </EmptyState>
      ) : mode === 'station' ? (
        <EmptyState icon={RadioTower} title={stationTitle ?? 'Radio'}>
          The station chooses what comes next.
        </EmptyState>
      ) : (
        <>
          <div className="flex h-9 shrink-0 items-center justify-between pr-2 pl-5">
            <h3 className="text-xs font-semibold text-faint">
              {upcoming.length > 0 ? formatCount(upcoming.length, 'song') + ' coming up' : 'Coming up'}
            </h3>
            <Button variant="plain" disabled={upcoming.length === 0} onClick={clearUpcoming} className="h-7 px-2.5">
              Clear
            </Button>
          </div>
          {upcoming.length > 0 ? (
            <UpcomingList entries={upcoming} />
          ) : (
            <p className="px-5 py-3 text-dim">{isPhone ? 'Hold' : 'Right-click'} any song and choose “Play Next” or “Play Last” to add it.</p>
          )}
        </>
      )}
    </div>
  );
}

function UpcomingList({ entries }: { entries: readonly QueueEntry[] }) {
  const move = usePlayer((state) => state.move);
  const area = useRef<HTMLDivElement>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const keys = useMemo(() => entries.map(({ key }) => key), [entries]);
  const draggedIndex = draggedKey === null ? -1 : keys.indexOf(draggedKey);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );
  const virtualizer = useVirtualizer({
    count: entries.length,
    getScrollElement: () => area.current,
    estimateSize: () => ROW_HEIGHT,
    getItemKey: (index) => keys[index] ?? index,
    overscan: 6,
    // The row being dragged stays, however far the list scrolls.
    rangeExtractor: (range) => {
      const visible = defaultRangeExtractor(range);
      return draggedIndex === -1 || visible.includes(draggedIndex)
        ? visible
        : [...visible, draggedIndex].sort((a, b) => a - b);
    },
  });

  const finish = ({ active, over }: DragEndEvent) => {
    setDraggedKey(null);
    if (over && over.id !== active.id) move(String(active.id), String(over.id));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[verticalOnly]}
      onDragStart={({ active }) => setDraggedKey(String(active.id))}
      onDragEnd={finish}
      onDragCancel={() => setDraggedKey(null)}
    >
      <div ref={area} className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        <SortableContext items={keys} strategy={verticalListSortingStrategy}>
          <div role="list" aria-label="Coming up" className="relative" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map(({ index, start }) => {
              const entry = entries[index];
              return entry && <QueueRow key={entry.key} entry={entry} style={{ top: start }} />;
            })}
          </div>
        </SortableContext>
      </div>
      {/* Outside the panel, because its blur would shift anything with a fixed position. */}
      {createPortal(
        <DragOverlay modifiers={[verticalOnly]} dropAnimation={{ duration: 180, easing: 'ease-out' }}>
          {entries[draggedIndex] && (
            <div className="glass-raised flex h-[50px] cursor-grabbing items-center gap-3 rounded-lg px-2">
              <RowContent entry={entries[draggedIndex]} />
            </div>
          )}
        </DragOverlay>,
        document.body,
      )}
    </DndContext>
  );
}

function QueueRow({ entry, style }: { entry: QueueEntry; style: CSSProperties }) {
  const app = useApp();
  const openMenu = useUi((state) => state.openMenu);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: entry.key });
  const player = app.player.getState();
  // Fingers scroll the list, so there only the handle moves a row.
  const isPhone = useIsPhone();

  const showMenu = (event: MouseEvent) => {
    event.preventDefault();
    const { entries, position } = app.player.getState();
    const first = entries[position + 1];
    const last = entries.at(-1);
    openMenu({
      x: event.clientX,
      y: event.clientY,
      items: trackMenu(app, [entry.track], {
        play: () => void player.jumpTo(entry.key),
        // These move this row, instead of adding the song a second time.
        playNext: () => first && player.move(entry.key, first.key),
        playLast: () => last && player.move(entry.key, last.key),
        removeLabel: 'Remove from Up Next',
        remove: () => player.removeFromQueue([entry.key]),
      }),
    });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!isDragging && event.key === 'Enter') void player.jumpTo(entry.key);
    else if (!isDragging && event.key === 'Delete') player.removeFromQueue([entry.key]);
    else listeners?.['onKeyDown']?.(event);
  };

  return (
    <div role="listitem" className="absolute inset-x-0" style={style}>
      <div
        ref={setNodeRef}
        {...attributes}
        {...(!isPhone && listeners)}
        role="button"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onDoubleClick={() => void player.jumpTo(entry.key)}
        onClick={() => isPhone && void player.jumpTo(entry.key)}
        onContextMenu={showMenu}
        aria-label={`${entry.track.title} by ${entry.track.artist}`}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        className={`group/row flex h-[50px] items-center gap-3 rounded-lg px-2 hover:bg-fill ${isDragging ? 'opacity-30' : ''}`}
      >
        <RowContent
          entry={entry}
          {...(!isPhone && { onRemove: () => player.removeFromQueue([entry.key]) })}
        />
        {isPhone && (
          <span
            {...listeners}
            aria-hidden
            onClick={(event) => event.stopPropagation()}
            className="-mr-2 flex h-full w-12 touch-none items-center justify-center text-faint"
          >
            <GripVertical size={18} />
          </span>
        )}
      </div>
    </div>
  );
}

function RowContent({ entry: { track }, onRemove }: { entry: QueueEntry; onRemove?: () => void }) {
  return (
    <>
      <Artwork artwork={track.artwork} size={36} className="size-9 rounded-md" />
      <div className="min-w-0 flex-1">
        <p className="truncate">{track.title}</p>
        <p className="truncate text-xs text-dim">{track.artist}</p>
      </div>
      <span className="text-xs text-faint tabular-nums group-focus-within/row:hidden group-hover/row:hidden">
        {formatClock(track.durationMs)}
      </span>
      {onRemove && (
        <span className="hidden group-focus-within/row:block group-hover/row:block">
          <IconButton
            icon={X}
            label="Remove from Up Next"
            size={14}
            tabIndex={-1}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={onRemove}
          />
        </span>
      )}
    </>
  );
}
