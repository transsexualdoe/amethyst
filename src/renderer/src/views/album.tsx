import { FILE_ALBUM_PREFIX } from '@shared/files';
import { Disc3 } from 'lucide-react';
import { useMemo } from 'react';
import { collectionMenu } from '@/app/menus';
import { useActions, useApp, useLibrary, useUi } from '@/app/stores';
import { Shelf } from '@/components/browse/shelf';
import { Cover, Hero, HeroSkeleton } from '@/components/library/hero';
import { Centered } from '@/components/ui/centered';
import { TrackTable } from '@/components/library/track-table';
import { Page } from '@/components/shell/page';
import { EmptyState, Problem } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';
import { formatYear } from '@/lib/format';
import { songsOnAlbum } from '@/lib/library-views';
import type { AlbumPage } from '@/musickit/catalog';

const COLUMNS = ['title', 'artist', 'plays', 'time'] as const;

export function AlbumView({ id, source }: { id: string; source: 'catalog' | 'library' }) {
  const { catalog } = useApp();
  const isFromFiles = id.startsWith(FILE_ALBUM_PREFIX);
  const local = useLocalAlbum(source === 'library' ? id : null);
  const { data, error, reload } = useRemote(local || isFromFiles ? null : `album:${source}:${id}`, (signal) =>
    catalog.album(id, source, signal),
  );
  const page = local ?? data;

  if (isFromFiles && !local) {
    return (
      <Centered>
        <EmptyState icon={Disc3} title="This album is gone">
          Its files are no longer in your music folders.
        </EmptyState>
      </Centered>
    );
  }
  if (error) {
    return (
      <Centered>
        <Problem error={error} onRetry={reload} />
      </Centered>
    );
  }
  return <Page label={page?.album.title ?? 'Album'}>{page ? <Album {...page} /> : <HeroSkeleton />}</Page>;
}

function Album({ album, tracks, notes, artistId, shelves }: AlbumPage) {
  const app = useApp();
  const actions = useActions();
  const navigate = useUi((state) => state.navigate);

  const openArtist = () => {
    if (artistId) navigate({ view: 'artist', id: artistId });
    else navigate({ view: 'artists', name: album.artist });
  };

  return (
    <>
      <Hero
        artwork={<Cover artwork={album.artwork} />}
        title={album.title}
        byline={
          <button type="button" onClick={openArtist} className="max-w-full truncate rounded hover:underline">
            {album.artist}
          </button>
        }
        detail={[album.genre, formatYear(album.releaseDate)].filter(Boolean).join(' · ')}
        notes={notes}
        tracks={tracks}
        menu={() => collectionMenu(app, album)}
        onAdd={album.source === 'catalog' ? () => void actions.addToLibrary(album) : undefined}
      />
      <TrackTable label={album.title} tracks={tracks} columns={COLUMNS} numbers="track" />
      <div className="pt-8">
        {shelves.map((shelf, index) => (
          <Shelf key={`${index}:${shelf.title}`} {...shelf} />
        ))}
      </div>
    </>
  );
}

/** An album from the library that is already on this computer. */
function useLocalAlbum(id: string | null): AlbumPage | null {
  const albums = useLibrary((state) => state.albums);
  const songs = useLibrary((state) => state.songs);
  return useMemo(() => {
    const album = id === null ? undefined : albums.find((candidate) => candidate.id === id);
    const tracks = album ? songsOnAlbum(songs, album.id) : [];
    return album && tracks.length > 0 ? { album, tracks, shelves: [] } : null;
  }, [id, albums, songs]);
}
