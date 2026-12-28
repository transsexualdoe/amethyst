import { playCountKey } from '@shared/track';
import { ChevronsUpDown, Play, Shuffle } from 'lucide-react';
import { useApp, useLibrary, useViewPrefs } from '@/app/stores';
import { LibraryGate } from '@/components/library/library-gate';
import { TrackTable } from '@/components/library/track-table';
import { Page, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/buttons';
import { formatCount, formatLength } from '@/lib/format';
import type { SortColumn } from '@/lib/sort';
import { nextSort, sortRows, tableRows } from '@/lib/table-rows';

const ORDERS: Partial<Record<SortColumn, string>> = {
  title: 'By title',
  artist: 'By artist',
  album: 'By album',
  dateAdded: 'Newest first',
  plays: 'Most played',
};

export function PhoneSongsView() {
  return (
    <LibraryGate>
      <Songs />
    </LibraryGate>
  );
}

function Songs() {
  const app = useApp();
  const songs = useLibrary((state) => state.songs);
  const sort = useViewPrefs((state) => state.songSort);
  const change = useViewPrefs((state) => state.change);
  const length = songs.reduce((total, song) => total + song.durationMs, 0);

  const play = (shuffle: boolean) => {
    const { playCounts, playTracks } = app.player.getState();
    const rows = sortRows(tableRows(songs), sort, (track) => playCounts[playCountKey(track)] ?? 0);
    void playTracks(
      rows.map(({ track }) => track),
      { shuffle },
    );
  };

  return (
    <Page label="Song list">
      <PageHeader title="Songs" detail={`${formatCount(songs.length, 'song')}, ${formatLength(length)}`} />
      <div className="flex gap-3 px-4">
        <Button variant="primary" icon={Play} onClick={() => play(false)} className="flex-1">
          Play
        </Button>
        <Button icon={Shuffle} onClick={() => play(true)} className="flex-1">
          Shuffle
        </Button>
      </div>
      <div className="relative mx-4 my-2 w-fit">
        <select
          aria-label="Order"
          value={sort.column in ORDERS ? sort.column : 'artist'}
          onChange={(event) => change({ songSort: nextSort(null, event.target.value as SortColumn) })}
          className="h-11 appearance-none bg-transparent pr-7 text-accent-ink [&>option]:bg-raised [&>option]:text-ink"
        >
          {Object.entries(ORDERS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <ChevronsUpDown size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-0.5 -translate-y-1/2 text-accent-ink" />
      </div>
      <TrackTable label="Songs" tracks={songs} columns={['title']} sort={sort} showArtwork />
    </Page>
  );
}
