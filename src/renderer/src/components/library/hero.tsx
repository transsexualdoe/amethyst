import { Ellipsis, Play, Plus, Shuffle } from 'lucide-react';
import { type MouseEvent, type ReactNode, useMemo } from 'react';
import type { Artwork as ArtworkInfo, Track } from '@shared/track';
import { usePlayer, useUi } from '@/app/stores';
import { Artwork } from '@/components/ui/artwork';
import { Button, IconButton } from '@/components/ui/buttons';
import { formatCount, formatLength } from '@/lib/format';
import type { MenuItem } from '@/stores/ui';

interface HeroProps {
  artwork: ReactNode;
  title: string;
  /** The artist or curator. */
  byline?: ReactNode;
  detail?: string;
  notes?: string | undefined;
  tracks: readonly Track[];
  menu: () => MenuItem[];
  onAdd?: (() => void) | undefined;
  /** One more button beside Shuffle. */
  action?: ReactNode;
}

/** The top of an album or playlist page. */
export function Hero({ artwork, title, byline, detail, notes, tracks, menu, onAdd, action }: HeroProps) {
  const playTracks = usePlayer((state) => state.playTracks);
  const openMenu = useUi((state) => state.openMenu);
  const isEmpty = tracks.length === 0;

  const showMenu = (event: MouseEvent<HTMLElement>) => {
    const { left, bottom } = event.currentTarget.getBoundingClientRect();
    openMenu({ x: left, y: bottom + 6, items: menu() });
  };

  return (
    <header className="flex items-end gap-7 px-7 pt-7 pb-6 phone:flex-col phone:items-center phone:gap-5 phone:px-5 phone:pt-3 phone:text-center">
      <div className="relative w-52 shrink-0 xl:w-60 phone:w-56">
        <div className="absolute -inset-5 rounded-full bg-accent/25 blur-3xl" aria-hidden />
        <div className="relative">{artwork}</div>
      </div>
      <div className="min-w-0 flex-1 phone:w-full">
        <h1 className="line-clamp-2 text-3xl phone:text-2xl font-bold tracking-tight text-balance">{title}</h1>
        {byline && <div className="mt-1 truncate text-xl text-accent-ink">{byline}</div>}
        <p className="mt-1.5 text-sm text-dim">
          {[detail, isEmpty ? '' : `${formatCount(tracks.length, 'song')}, ${formatLength(lengthOf(tracks))}`]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {notes && (
          <p title={notes} className="mt-3 line-clamp-2 max-w-2xl text-dim select-text">
            {notes}
          </p>
        )}
        <div className="mt-5 flex items-center gap-2 phone:gap-3">
          <Button
            variant="primary"
            icon={Play}
            disabled={isEmpty}
            onClick={() => void playTracks(tracks, { shuffle: false })}
            className="min-w-26 phone:flex-1"
          >
            Play
          </Button>
          <Button icon={Shuffle} disabled={isEmpty} onClick={() => void playTracks(tracks, { shuffle: true })} className="min-w-26 phone:flex-1">
            Shuffle
          </Button>
          {action}
          {onAdd && <IconButton icon={Plus} label="Add to Library" size={18} onClick={onAdd} />}
          <IconButton icon={Ellipsis} label="More" size={18} aria-haspopup="menu" onClick={showMenu} />
        </div>
      </div>
    </header>
  );
}

function lengthOf(tracks: readonly Track[]): number {
  return tracks.reduce((total, track) => total + track.durationMs, 0);
}

export function Cover({ artwork }: { artwork: ArtworkInfo | undefined }) {
  return <Artwork artwork={artwork} size={240} className="w-full rounded-xl shadow-[0_18px_44px_-14px_rgb(0_0_0/0.9)]" />;
}

/** The first four covers of a playlist, or a single one if there are fewer. */
export function PlaylistCover({ tracks }: { tracks: readonly Track[] }) {
  const covers = useMemo(() => {
    const byUrl = new Map(tracks.flatMap(({ artwork }) => (artwork ? [[artwork.url, artwork] as const] : [])));
    return [...byUrl.values()].slice(0, 4);
  }, [tracks]);

  if (covers.length < 4) return <Cover artwork={covers[0]} />;
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-xl shadow-[0_18px_44px_-14px_rgb(0_0_0/0.9)]">
      {covers.map((artwork) => (
        <Artwork key={artwork.url} artwork={artwork} size={120} className="w-full" />
      ))}
    </div>
  );
}

/** The space of a hero while its page is loading. */
export function HeroSkeleton() {
  return (
    <div role="status" aria-label="Loading" className="flex animate-shimmer items-end gap-7 px-7 pt-7">
      <div className="aspect-square w-52 rounded-xl bg-fill xl:w-60" />
      <div className="flex-1">
        <div className="h-9 w-2/5 rounded-lg bg-fill" />
        <div className="mt-3 h-5 w-1/4 rounded bg-fill" />
        <div className="mt-8 h-8 w-56 rounded-lg bg-fill" />
      </div>
    </div>
  );
}
