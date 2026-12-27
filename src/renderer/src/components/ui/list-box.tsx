import { useVirtualizer } from '@tanstack/react-virtual';
import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef } from 'react';

interface ListBoxProps<T> {
  label: string;
  items: readonly T[];
  /** −1 if nothing is chosen. */
  chosenIndex: number;
  onChoose: (item: T) => void;
  rowHeight: number;
  keyOf: (item: T) => string;
  children: (item: T) => ReactNode;
  className?: string;
  rowClassName: (isChosen: boolean) => string;
}

/** A list to choose one thing from, with the mouse or the arrow keys. It can be any length. */
export function ListBox<T>(props: ListBoxProps<T>) {
  const { label, items, chosenIndex, onChoose, rowHeight, keyOf, children, className = '', rowClassName } = props;
  const area = useRef<HTMLDivElement>(null);
  const listId = useId();
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => area.current,
    estimateSize: () => rowHeight,
    overscan: 6,
  });

  useEffect(() => {
    if (chosenIndex >= 0) virtualizer.scrollToIndex(chosenIndex);
  }, [virtualizer, chosenIndex]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    const targets: Record<string, number> = {
      ArrowDown: chosenIndex + 1,
      ArrowUp: chosenIndex - 1,
      Home: 0,
      End: items.length - 1,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const item = items[target];
    if (item !== undefined) onChoose(item);
  };

  return (
    <div
      ref={area}
      role="listbox"
      tabIndex={0}
      aria-label={label}
      aria-activedescendant={chosenIndex >= 0 ? `${listId}-${chosenIndex}` : undefined}
      onKeyDown={onKeyDown}
      className={`group/list min-h-0 flex-1 overflow-y-auto focus-visible:-outline-offset-2 ${className}`}
    >
      <div role="presentation" className="relative" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map(({ index, start }) => {
          const item = items[index];
          if (item === undefined) return null;
          return (
            <div
              key={keyOf(item)}
              id={`${listId}-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === chosenIndex}
              onMouseDown={(event) => event.button === 0 && onChoose(item)}
              style={{ transform: `translateY(${start}px)`, height: rowHeight }}
              className={`absolute inset-x-0 flex items-center outline-none ${rowClassName(index === chosenIndex)}`}
            >
              {children(item)}
            </div>
          );
        })}
      </div>
    </div>
  );
}
