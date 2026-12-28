import { createContext, type ReactNode, use, useLayoutEffect, useState } from 'react';
import { useUi } from '@/app/stores';

const ScrollArea = createContext<HTMLElement | null>(null);
/** Where each visited page was scrolled to, by its place in the history. */
const positions = new Map<number, number>();

/** The element that scrolls, for long lists that only draw what is visible. */
export function useScrollArea(): HTMLElement | null {
  return use(ScrollArea);
}

/** A page that scrolls as a whole, and is where it was after going back. */
export function Page({ children, label }: { children: ReactNode; label: string }) {
  const visit = useUi((state) => state.visit);
  const [area, setArea] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    area?.scrollTo(0, positions.get(visit) ?? 0);
  }, [area, visit]);

  return (
    <div
      ref={setArea}
      role="region"
      aria-label={label}
      onScroll={(event) => positions.set(visit, event.currentTarget.scrollTop)}
      className="h-full overflow-x-hidden overflow-y-auto"
    >
      <ScrollArea value={area}>
        <div className="min-h-full pb-8">{children}</div>
      </ScrollArea>
    </div>
  );
}

export function PageHeader({ title, detail, children }: { title: string; detail?: string; children?: ReactNode }) {
  return (
    <header className="flex min-h-10 flex-wrap items-end justify-between gap-x-6 gap-y-3 px-7 pt-6 pb-4 phone:items-center phone:px-4 phone:pt-4">
      <div className="min-w-0 phone:flex-1">
        <h1 className="truncate text-3xl font-bold tracking-tight">{title}</h1>
        {detail && <p className="mt-0.5 truncate text-dim">{detail}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2 pb-1 phone:pb-0">{children}</div>}
    </header>
  );
}
