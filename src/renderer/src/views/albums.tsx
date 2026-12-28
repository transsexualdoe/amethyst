import { ChevronsUpDown } from 'lucide-react';
import { useMemo } from 'react';
import { useIsPhone, useLibrary, useViewPrefs } from '@/app/stores';
import { AlbumGrid } from '@/components/library/album-grid';
import { LibraryGate } from '@/components/library/library-gate';
import { TrackTable } from '@/components/library/track-table';
import { Page, PageHeader } from '@/components/shell/page';
import { Segmented } from '@/components/ui/buttons';
import { formatCount } from '@/lib/format';
import { type AlbumSort, sortAlbums } from '@/lib/sort';
import { LAYOUTS } from './songs';

const ORDERS: Record<AlbumSort, string> = {
  artist: 'By artist',
  title: 'By title',
  year: 'Newest release first',
  dateAdded: 'Newest in library first',
};
const COLUMNS = ['title', 'time', 'artist', 'album', 'plays', 'dateAdded'] as const;

export function AlbumsView() {
  return (
    <LibraryGate>
      <Albums />
    </LibraryGate>
  );
}

function Albums() {
  const albums = useLibrary((state) => state.albums);
  const songs = useLibrary((state) => state.songs);
  const isPhone = useIsPhone();
  const chosenLayout = useViewPrefs((state) => state.albumsLayout);
  // Phones have a page with all songs already.
  const layout = isPhone ? 'grid' : chosenLayout;
  const order = useViewPrefs((state) => state.albumSort);
  const change = useViewPrefs((state) => state.change);
  const sorted = useMemo(() => sortAlbums(albums, order), [albums, order]);

  return (
    <Page label="Albums">
      <PageHeader title="Albums" detail={formatCount(albums.length, 'album')}>
        {layout === 'grid' && (
          <div className="relative">
            <select
              aria-label="Order"
              value={order}
              onChange={(event) => change({ albumSort: event.target.value as AlbumSort })}
              className="h-7.5 phone:h-11 appearance-none rounded-lg bg-fill pr-8 pl-3 transition hover:bg-fill-strong [&>option]:bg-raised"
            >
              {Object.entries(ORDERS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronsUpDown size={13} aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-dim" />
          </div>
        )}
        {!isPhone && (
          <Segmented
            label="Layout"
            value={layout}
            options={LAYOUTS}
            onChange={(albumsLayout) => change({ albumsLayout })}
          />
        )}
      </PageHeader>
      {layout === 'grid' ? (
        <AlbumGrid label="Albums" items={sorted} />
      ) : (
        <TrackTable
          label="Songs by album"
          tracks={songs}
          columns={COLUMNS}
          initialSort={{ column: 'album', direction: 'ascending' }}
          showArtwork
        />
      )}
    </Page>
  );
}
