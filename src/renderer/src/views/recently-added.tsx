import type { Track } from '@shared/track';
import { useId, useMemo, useState } from 'react';
import { useLibrary } from '@/app/stores';
import { SongTile, Tile } from '@/components/browse/tile';
import { LibraryGate } from '@/components/library/library-gate';
import { TileGrid } from '@/components/library/tile-grid';
import { Page, PageHeader } from '@/components/shell/page';
import { type DateGroup, groupByDateAdded, recentItems } from '@/lib/recent';
import type { Album } from '@/musickit/collections';

export function RecentlyAddedView() {
  const albums = useLibrary((state) => state.albums);
  const songs = useLibrary((state) => state.songs);
  const [now] = useState(() => new Date());
  const groups = useMemo(() => groupByDateAdded(recentItems(albums, songs), now), [albums, songs, now]);
  return (
    <LibraryGate>
      <Page label="Recently Added">
        <PageHeader title="Recently Added" />
        {groups.map((group) => (
          <Group key={group.label} {...group} />
        ))}
      </Page>
    </LibraryGate>
  );
}

function Group({ label, items }: DateGroup<Album | Track>) {
  const headingId = useId();
  const songs = useMemo(() => items.filter((item): item is Track => !isAlbum(item)), [items]);
  return (
    <section aria-labelledby={headingId} className="pb-8">
      <div className="flex items-baseline gap-2.5 px-7 pt-1 phone:px-4 pb-3">
        <h2 id={headingId} className="text-xl font-bold tracking-tight">
          {label}
        </h2>
        <span className="text-dim tabular-nums">{items.length.toLocaleString('en-US')}</span>
      </div>
      <TileGrid label={`Added: ${label}`} items={items}>
        {(item, size) => (isAlbum(item) ? <Tile item={item} size={size} /> : <SongTile song={item} among={songs} size={size} />)}
      </TileGrid>
    </section>
  );
}

function isAlbum(item: Album | Track): item is Album {
  return 'kind' in item;
}
