import { Play, Shuffle } from 'lucide-react';
import { useApp, usePlayer } from '@/app/stores';
import { Shelf } from '@/components/browse/shelf';
import { Tile } from '@/components/browse/tile';
import { HeroSkeleton } from '@/components/library/hero';
import { Centered } from '@/components/ui/centered';
import { SongSection } from '@/components/library/song-section';
import { Page } from '@/components/shell/page';
import { Artwork } from '@/components/ui/artwork';
import { Button } from '@/components/ui/buttons';
import { Problem } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';
import type { ArtistPage } from '@/musickit/catalog';

const COLUMNS = ['title', 'album', 'time'] as const;
const TOP_SONGS = 10;

export function ArtistView({ id }: { id: string }) {
  const { catalog } = useApp();
  const { data, error, reload } = useRemote(`artist:${id}`, (signal) => catalog.artist(id, signal));
  if (error) {
    return (
      <Centered>
        <Problem error={error} onRetry={reload} />
      </Centered>
    );
  }
  return <Page label={data?.artist.title ?? 'Artist'}>{data ? <Artist {...data} /> : <HeroSkeleton />}</Page>;
}

function Artist({ artist, topSongs, latest, shelves }: ArtistPage) {
  const playTracks = usePlayer((state) => state.playTracks);
  return (
    <>
      <header className="flex items-center gap-7 px-7 pt-7 pb-6">
        <div className="relative shrink-0">
          <div className="absolute -inset-4 rounded-full bg-accent/25 blur-3xl" aria-hidden />
          <Artwork artwork={artist.artwork} size={176} isRound className="relative w-44" />
        </div>
        <div className="min-w-0">
          <h1 className="line-clamp-2 text-3xl font-bold tracking-tight">{artist.title}</h1>
          {artist.genre && <p className="mt-1 text-dim">{artist.genre}</p>}
          <div className="mt-5 flex gap-2">
            <Button
              variant="primary"
              icon={Play}
              disabled={topSongs.length === 0}
              onClick={() => void playTracks(topSongs, { shuffle: false })}
            >
              Play
            </Button>
            <Button
              icon={Shuffle}
              disabled={topSongs.length === 0}
              onClick={() => void playTracks(topSongs, { shuffle: true })}
            >
              Shuffle
            </Button>
          </div>
        </div>
      </header>

      {topSongs.length > 0 && (
        <div className="flex gap-2">
          {latest && (
            <section aria-label="Latest Release" className="w-56 shrink-0 pb-6 pl-7">
              <h2 className="mb-2 flex h-9 items-center pb-1 text-xl font-semibold tracking-tight">Latest Release</h2>
              <Tile item={latest} size={196} showYear />
            </section>
          )}
          <div className="min-w-0 flex-1">
            <SongSection title="Top Songs" tracks={topSongs} columns={COLUMNS} shownAtFirst={TOP_SONGS} isNumbered />
          </div>
        </div>
      )}
      {shelves.map((shelf, index) => (
        <Shelf key={`${index}:${shelf.title}`} {...shelf} showYear />
      ))}
    </>
  );
}
