import { useVirtualizer } from '@tanstack/react-virtual';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { useIsPhone } from '@/app/stores';
import { useScrollArea } from '@/components/shell/page';
import { useOffsetIn } from '@/hooks/use-offset';

const MIN_TILE = 152;
const GAP = 22;
/** Title, artist and the space above them. */
const CAPTION = 44;
/** Its text is bigger there. */
const PHONE_CAPTION = 50;

interface TileGridProps<T> {
  label: string;
  items: readonly T[];
  /** Draws one tile that is this many pixels wide. */
  children: (item: T, size: number) => ReactNode;
}

/** Covers in as many columns as fit. Only the visible rows exist. */
export function TileGrid<T extends { id: string }>({ label, items, children }: TileGridProps<T>) {
  const caption = useIsPhone() ? PHONE_CAPTION : CAPTION;
  const area = useScrollArea();
  const grid = useRef<HTMLDivElement>(null);
  const offset = useOffsetIn(area, grid);
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = grid.current;
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const columns = Math.max(Math.floor((width + GAP) / (MIN_TILE + GAP)), 1);
  const tile = Math.max((width - GAP * (columns - 1)) / columns, 0);
  const rowHeight = Math.round(tile + caption + GAP);
  const virtualizer = useVirtualizer({
    count: width === 0 ? 0 : Math.ceil(items.length / columns),
    getScrollElement: () => area,
    estimateSize: () => rowHeight,
    scrollMargin: offset,
    overscan: 2,
  });

  // The rows change height with the window, which the virtualizer has to be told.
  useLayoutEffect(() => virtualizer.measure(), [virtualizer, rowHeight]);

  return (
    <div className="px-7 phone:px-4">
      <div
        ref={grid}
        role="list"
        aria-label={label}
        className="relative"
        style={{ height: Math.max(virtualizer.getTotalSize() - GAP, 0) }}
      >
        {virtualizer.getVirtualItems().map((row) => (
          <div
            key={row.key}
            role="presentation"
            className="absolute inset-x-0 grid"
            style={{
              transform: `translateY(${row.start - offset}px)`,
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              columnGap: GAP,
            }}
          >
            {items.slice(row.index * columns, (row.index + 1) * columns).map((item) => (
              <div key={item.id} role="listitem" className="min-w-0">
                {children(item, tile)}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
