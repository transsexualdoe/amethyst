import type { ReactNode } from 'react';

export function Centered({ children }: { children: ReactNode }) {
  return <div className="flex h-full min-h-80 w-full">{children}</div>;
}
