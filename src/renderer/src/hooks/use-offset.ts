import { type RefObject, useCallback, useLayoutEffect, useState } from 'react';

/** How far an element is below the start of the area it scrolls in. */
export function useOffsetIn(area: HTMLElement | null, element: RefObject<HTMLElement | null>): number {
  const [offset, setOffset] = useState(0);

  const measure = useCallback(() => {
    if (!area || !element.current) return;
    const top = element.current.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
    // oxlint-disable-next-line react/set-state-in-effect -- the place on the screen is only known after drawing
    setOffset(Math.round(top));
  }, [area, element]);

  // Something may have moved from one list on the page to another, which leaves its whole height the same.
  useLayoutEffect(measure);

  useLayoutEffect(() => {
    if (!area) return;
    // Whatever is above the element also counts towards the height of the contents.
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    if (area.firstElementChild) observer.observe(area.firstElementChild);
    return () => observer.disconnect();
  }, [area, measure]);

  return offset;
}
