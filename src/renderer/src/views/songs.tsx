import { Columns3, Disc3, List, Search, Shuffle } from 'lucide-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { useLibrary, usePlayer, useViewPrefs } from '@/app/stores';
import { AlbumGrid } from '@/components/library/album-grid';
import { ColumnBrowser } from '@/components/library/column-browser';
import { LibraryGate } from '@/components/library/library-gate';
import { TrackTable } from '@/components/library/track-table';
import { Page, PageHeader } from '@/components/shell/page';
import { Button, IconButton, Segmented } from '@/components/ui/buttons';
import { EmptyState } from '@/components/ui/feedback';
import { formatCount, formatLength } from '@/lib/format';
import { type ColumnSelection, filterTracks, narrowSelection } from '@/lib/library-filter';
import { albumsWith } from '@/lib/library-views';
import { sortAlbums } from '@/lib/sort';
import type { Layout } from '@/stores/view-prefs';

const COLUMNS = ['title', 'time', 'artist', 'album', 'genre', 'plays', 'dateAdded'] as const;
const everything: ColumnSelection = { genre: null, artist: null, album: null };

export const LAYOUTS: { value: Layout; label: string; icon: typeof List }[] = [
  { value: 'list', label: 'Show songs in a list', icon: List },
  { value: 'grid', label: 'Show album covers', icon: Disc3 },
];

export function SongsView() {
  return (
    <LibraryGate>
      <Songs />
    </LibraryGate>
  );
}

/** Every song in the library, with the column browser and a filter above the table. */
function Songs() {
  const songs = useLibrary((state) => state.songs);
  const albums = useLibrary((state) => state.albums);
  const layout = useViewPrefs((state) => state.songsLayout);
  const sort = useViewPrefs((state) => state.songSort);
  const isBrowserOpen = useViewPrefs((state) => state.isColumnBrowserOpen);
  const change = useViewPrefs((state) => state.change);
  const playTracks = usePlayer((state) => state.playTracks);
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<ColumnSelection>(everything);

  // A choice may be gone after the library was refreshed.
  const selection = useMemo(() => narrowSelection(songs, chosen), [songs, chosen]);
  const filterText = useDeferredValue(text);
  const shown = useMemo(
    () => filterTracks(songs, isBrowserOpen ? selection : everything, filterText),
    [songs, selection, isBrowserOpen, filterText],
  );
  const covers = useMemo(
    () => (layout === 'grid' ? sortAlbums(albumsWith(shown, albums), 'artist') : []),
    [layout, shown, albums],
  );
  const length = useMemo(() => shown.reduce((total, song) => total + song.durationMs, 0), [shown]);

  return (
    <div className="flex h-full flex-col">
      <PageHeader title="Songs" detail={`${formatCount(shown.length, 'song')}, ${formatLength(length)}`}>
        <Button icon={Shuffle} disabled={shown.length === 0} onClick={() => void playTracks(shown, { shuffle: true })}>
          Shuffle All
        </Button>
        <div className="relative">
          <Search size={13} aria-hidden className="absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
          <input
            type="search"
            aria-label="Filter songs"
            placeholder="Filter"
            spellCheck={false}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => event.key === 'Escape' && setText('')}
            className="h-7.5 w-44 rounded-lg border border-line bg-black/25 pr-2 pl-7.5 transition outline-none placeholder:text-faint focus:border-accent focus:ring-3 focus:ring-accent/25"
          />
        </div>
        <IconButton
          icon={Columns3}
          label="Column browser"
          isOn={isBrowserOpen}
          onClick={() => change({ isColumnBrowserOpen: !isBrowserOpen })}
        />
        <Segmented
          label="Layout"
          value={layout}
          options={LAYOUTS}
          onChange={(songsLayout) => change({ songsLayout })}
        />
      </PageHeader>
      {isBrowserOpen && <ColumnBrowser tracks={songs} selection={selection} onSelect={setChosen} />}
      <div className="min-h-0 flex-1 border-t border-line">
        <Page label="Song list">
          {shown.length === 0 ? (
            <EmptyState icon={Search} title="No songs match">Try fewer words, or choose “All” in the columns above.</EmptyState>
          ) : layout === 'list' ? (
            <TrackTable
              label="Songs"
              tracks={shown}
              columns={COLUMNS}
              sort={sort}
              onSort={(songSort) => change({ songSort })}
              showArtwork
            />
          ) : (
            <div className="pt-6">
              <AlbumGrid label="Albums" items={covers} />
            </div>
          )}
        </Page>
      </div>
    </div>
  );
}
