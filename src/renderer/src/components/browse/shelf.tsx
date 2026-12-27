import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/buttons';
import type { Shelf as ShelfData } from '@/musickit/catalog';
import { Tile } from './tile';

/** A titled row of tiles that scrolls sideways. */
export function Shelf({ title, items, showYear = false }: ShelfData & { showYear?: boolean }) {
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ canGoLeft: false, canGoRight: false });

  const readEdges = () => {
    const element = list.current;
    if (!element) return;
    const { scrollLeft, scrollWidth, clientWidth } = element;
    setEdges({ canGoLeft: scrollLeft > 4, canGoRight: scrollLeft + clientWidth < scrollWidth - 4 });
  };

  useEffect(() => {
    if (!list.current) return;
    const observer = new ResizeObserver(readEdges);
    observer.observe(list.current);
    return () => observer.disconnect();
  }, [items]);

  const turn = (direction: 1 | -1) => {
    const element = list.current;
    element?.scrollBy({ left: direction * element.clientWidth * 0.82, behavior: 'smooth' });
  };

  return (
    <section aria-label={title} className="pt-3 pb-6">
      <div className="mb-3 flex items-center justify-between px-7">
        <h2 className="truncate text-xl font-semibold tracking-tight">{title}</h2>
        <div className="flex">
          <IconButton icon={ChevronLeft} label="Scroll back" disabled={!edges.canGoLeft} onClick={() => turn(-1)} />
          <IconButton icon={ChevronRight} label="Scroll on" disabled={!edges.canGoRight} onClick={() => turn(1)} />
        </div>
      </div>
      <ul ref={list} onScroll={readEdges} className="flex gap-5 overflow-x-auto px-7 pb-1 scrollbar-none">
        {items.map((item) => (
          <li key={`${item.kind}:${item.id}`} className="w-40 shrink-0 xl:w-44">
            <Tile item={item} showYear={showYear} />
          </li>
        ))}
      </ul>
    </section>
  );
}
