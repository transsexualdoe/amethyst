import type { ReactNode } from 'react';

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-sm font-semibold text-accent-ink">{title}</h3>
      <div className="divide-y divide-line rounded-xl border border-line bg-white/[0.035]">{children}</div>
    </section>
  );
}

interface RowProps {
  title: string;
  children?: ReactNode;
  control?: ReactNode;
  /** On a phone, big controls get a line of their own. */
  isWide?: boolean;
}

export function Row({ title, children, control, isWide = false }: RowProps) {
  return (
    <div className={`flex items-center justify-between gap-6 px-4 py-3 ${isWide ? 'phone:flex-col phone:items-start phone:gap-3' : ''}`}>
      <div className="min-w-0">
        <p className="font-medium">{title}</p>
        {children && <div className="mt-0.5 text-sm text-dim">{children}</div>}
      </div>
      {control}
    </div>
  );
}
