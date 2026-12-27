import { useApp, useUi } from '@/app/stores';
import { Chips } from '@/components/browse/chips';
import { Shelf } from '@/components/browse/shelf';
import { Centered } from '@/components/ui/centered';
import { SongSection } from '@/components/library/song-section';
import { Page, PageHeader } from '@/components/shell/page';
import { Problem, SkeletonShelf } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';
import type { BrowsePage } from '@/musickit/catalog';

const COLUMNS = ['title', 'time', 'artist', 'album'] as const;
const FEW_SONGS = 10;

/** The charts, for all music or one genre. */
export function BrowseView({ genreId }: { genreId: string | undefined }) {
  const { catalog } = useApp();
  const navigate = useUi((state) => state.navigate);
  const genres = useRemote('genres', (signal) => catalog.genres(signal));
  const charts = useRemote(`browse:${genreId ?? ''}`, (signal) => catalog.browse(genreId, signal));

  return (
    <Page label="Browse">
      <PageHeader title="Browse" />
      {genres.data && (
        <Chips
          label="Genres"
          options={genres.data}
          chosen={genreId}
          allLabel="All Genres"
          onChoose={(id) => navigate(id ? { view: 'browse', genreId: id } : { view: 'browse' })}
        />
      )}
      {charts.error ? (
        <Centered>
          <Problem error={charts.error} onRetry={charts.reload} />
        </Centered>
      ) : charts.data ? (
        <Charts {...charts.data} />
      ) : (
        <SkeletonShelf />
      )}
    </Page>
  );
}

function Charts({ songs, shelves }: BrowsePage) {
  return (
    <>
      {songs && <SongSection {...songs} columns={COLUMNS} shownAtFirst={FEW_SONGS} isNumbered />}
      {shelves.map((shelf, index) => (
        <Shelf key={`${index}:${shelf.title}`} {...shelf} />
      ))}
    </>
  );
}
