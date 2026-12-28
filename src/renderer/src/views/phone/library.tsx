import type { Track } from '@shared/track';
import { ChevronRight, Disc3, ListMusic, type LucideIcon, MicVocal, Music, Settings, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useLibrary, useUi } from '@/app/stores';
import { SongTile, Tile } from '@/components/browse/tile';
import { LibraryGate } from '@/components/library/library-gate';
import { TileGrid } from '@/components/library/tile-grid';
import { Page, PageHeader } from '@/components/shell/page';
import { Button, IconButton } from '@/components/ui/buttons';
import { groupByDateAdded, recentItems } from '@/lib/recent';
import type { Album } from '@/musickit/collections';
import type { Route } from '@/stores/ui';

const PLACES: { route: Route; label: string; icon: LucideIcon }[] = [
  { route: { view: 'mixes' }, label: 'Your Mixes', icon: Sparkles },
  { route: { view: 'playlists' }, label: 'Playlists', icon: ListMusic },
  { route: { view: 'artists' }, label: 'Artists', icon: MicVocal },
  { route: { view: 'albums' }, label: 'Albums', icon: Disc3 },
  { route: { view: 'songs' }, label: 'Songs', icon: Music },
];
const SHOWN = 12;

/** The way to everything in the library, in the place of the sidebar. */
export function PhoneLibraryView() {
  const navigate = useUi((state) => state.navigate);
  const openDialog = useUi((state) => state.openDialog);
  return (
    <LibraryGate>
      <Page label="Library">
        <PageHeader title="Library">
          <IconButton icon={Settings} label="Settings" size={24} onClick={() => openDialog({ type: 'settings' })} />
        </PageHeader>
        <ul className="mx-4 divide-y divide-line">
          {PLACES.map(({ route, label, icon: Icon }) => (
            <li key={label}>
              <button type="button" onClick={() => navigate(route)} className="flex h-14 w-full items-center gap-4 text-left text-lg active:bg-fill">
                <Icon size={24} strokeWidth={1.8} aria-hidden className="text-accent" />
                <span className="flex-1">{label}</span>
                <ChevronRight size={20} aria-hidden className="text-faint" />
              </button>
            </li>
          ))}
        </ul>
        <RecentlyAdded />
      </Page>
    </LibraryGate>
  );
}

function RecentlyAdded() {
  const albums = useLibrary((state) => state.albums);
  const songs = useLibrary((state) => state.songs);
  const navigate = useUi((state) => state.navigate);
  const [now] = useState(() => new Date());
  const newest = useMemo(
    () =>
      groupByDateAdded(recentItems(albums, songs), now)
        .flatMap(({ items }) => items)
        .slice(0, SHOWN),
    [albums, songs, now],
  );
  const loose = useMemo(() => newest.filter((item): item is Track => !isAlbum(item)), [newest]);
  return (
    <section aria-label="Recently Added" className="pt-7">
      <div className="flex items-center justify-between pr-1 pb-2 pl-4">
        <h2 className="text-xl font-bold tracking-tight">Recently Added</h2>
        <Button variant="plain" onClick={() => navigate({ view: 'recently-added' })}>
          Show All
        </Button>
      </div>
      <TileGrid label="Recently Added" items={newest}>
        {(item, size) => (isAlbum(item) ? <Tile item={item} size={size} /> : <SongTile song={item} among={loose} size={size} />)}
      </TileGrid>
    </section>
  );
}

function isAlbum(item: Album | Track): item is Album {
  return 'kind' in item;
}
