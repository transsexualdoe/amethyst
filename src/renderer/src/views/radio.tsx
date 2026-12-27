import { RadioTower } from 'lucide-react';
import { useState } from 'react';
import { useApp, useSession } from '@/app/stores';
import { Chips } from '@/components/browse/chips';
import { Shelf } from '@/components/browse/shelf';
import { AlbumGrid } from '@/components/library/album-grid';
import { Centered } from '@/components/ui/centered';
import { Page, PageHeader } from '@/components/shell/page';
import { EmptyState, Problem, SkeletonShelf } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';
import type { Genre, RadioPage } from '@/musickit/catalog';

export function RadioView() {
  const { catalog } = useApp();
  const signedIn = useSession((state) => state.isSignedIn);
  const { data, error, reload } = useRemote(`radio:${signedIn ? 'personal' : ''}`, (signal) =>
    catalog.radio({ signedIn }, signal),
  );

  return (
    <Page label="Radio">
      <PageHeader title="Radio" />
      {error ? (
        <Centered>
          <Problem error={error} onRetry={reload} />
        </Centered>
      ) : data ? (
        <Radio {...data} />
      ) : (
        <SkeletonShelf />
      )}
    </Page>
  );
}

function Radio({ live, personal, recent, genres }: RadioPage) {
  if (live.length + recent.length + genres.length === 0 && !personal) {
    return (
      <Centered>
        <EmptyState icon={RadioTower} title="No stations here">
          Apple has no radio stations for your country or region.
        </EmptyState>
      </Centered>
    );
  }
  return (
    <>
      {live.length > 0 && <Shelf title="Live Now" items={live} />}
      {(personal || recent.length > 0) && (
        <Shelf title="Your Stations" items={[...(personal ? [personal] : []), ...recent]} />
      )}
      {genres.length > 0 && <StationsByGenre genres={genres} />}
    </>
  );
}

function StationsByGenre({ genres }: { genres: Genre[] }) {
  const { catalog } = useApp();
  const [genreId, setGenreId] = useState(genres[0]?.id);
  const { data, error, reload } = useRemote(genreId ? `stations:${genreId}` : null, (signal) =>
    catalog.stationsIn(genreId ?? '', signal),
  );
  return (
    <section aria-label="Stations by genre" className="pt-3">
      <h2 className="mb-3 px-7 text-xl font-semibold tracking-tight">By Genre</h2>
      <Chips label="Genres" options={genres} chosen={genreId} onChoose={setGenreId} />
      {error ? <Problem error={error} onRetry={reload} /> : data ? <AlbumGrid label="Stations" items={data} /> : <SkeletonShelf />}
    </section>
  );
}
