import { LoaderCircle, type LucideIcon, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import type { MusicError } from '@/musickit/errors';
import { Button } from './buttons';

export function Equalizer({ isPlaying }: { isPlaying: boolean }) {
  return (
    <span className="equalizer" data-playing={isPlaying || undefined} role="img" aria-label={isPlaying ? 'Playing' : 'Paused'}>
      <i />
      <i />
      <i />
    </span>
  );
}

export function Spinner({ size = 18, label = 'Loading' }: { size?: number; label?: string }) {
  return <LoaderCircle size={size} role="status" aria-label={label} className="animate-spin text-accent" />;
}

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <div className="m-auto flex max-w-sm animate-fade flex-col items-center gap-2 px-6 py-16 text-center">
      <Icon size={40} strokeWidth={1.25} className="mb-2 text-accent/80" aria-hidden />
      <h2 className="text-lg font-semibold">{title}</h2>
      {children && <div className="text-dim">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Problem({ error, onRetry }: { error: MusicError; onRetry: () => void }) {
  return (
    <EmptyState icon={WifiOff} title="This could not be loaded" action={<Button onClick={onRetry}>Try Again</Button>}>
      {error.message}
    </EmptyState>
  );
}

/** Grey shapes in the place of tiles that are still loading. */
export function SkeletonShelf() {
  return (
    <div className="flex animate-shimmer gap-5 overflow-hidden px-7" role="status" aria-label="Loading">
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="w-40 shrink-0">
          <div className="aspect-square rounded-lg bg-fill" />
          <div className="mt-2.5 h-3 w-4/5 rounded bg-fill" />
          <div className="mt-2 h-2.5 w-1/2 rounded bg-fill" />
        </div>
      ))}
    </div>
  );
}
