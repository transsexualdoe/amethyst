import { MicVocal, Play, Shuffle } from 'lucide-react';
import { useMemo } from 'react';
import { useIsPhone, useLibrary, usePlayer, useUi } from '@/app/stores';
import { AlbumGrid } from '@/components/library/album-grid';
import { LibraryGate } from '@/components/library/library-gate';
import { TrackTable } from '@/components/library/track-table';
import { Page, PageHeader } from '@/components/shell/page';
import { Artwork } from '@/components/ui/artwork';
import { Button } from '@/components/ui/buttons';
import { EmptyState } from '@/components/ui/feedback';
import { ListBox } from '@/components/ui/list-box';
import { formatCount } from '@/lib/format';
import { albumsWith, artistsIn, type LibraryArtist } from '@/lib/library-views';
import { sortAlbums } from '@/lib/sort';

const COLUMNS = ['title', 'time', 'album', 'plays'] as const;

export function ArtistsView({ name }: { name: string | undefined }) {
  return (
    <LibraryGate>
      <Artists name={name} />
    </LibraryGate>
  );
}

/** Artists on the left, and everything by the chosen one on the right. */
function Artists({ name }: { name: string | undefined }) {
  const songs = useLibrary((state) => state.songs);
  const artists = useMemo(() => artistsIn(songs), [songs]);
  const isPhone = useIsPhone();
  const named = artists.find((artist) => artist.name === name);
  const chosen = named ?? (name === undefined && !isPhone ? artists[0] : undefined);
  const page = chosen ? (
    <ArtistPage key={chosen.name} name={chosen.name} songs={chosen.songs} />
  ) : (
    <EmptyState icon={MicVocal} title={name ?? 'No artists'}>
      Nothing by this artist is in your library.
    </EmptyState>
  );

  if (isPhone) {
    // The list stays under the page, so that it is where it was after going back.
    return (
      <div className="relative h-full">
        <div inert={name !== undefined} className={`flex h-full ${name === undefined ? '' : 'invisible'}`}>
          <ArtistList artists={artists} chosen={undefined} />
        </div>
        {name !== undefined && <div className="absolute inset-0">{page}</div>}
      </div>
    );
  }
  return (
    <div className="flex h-full">
      <ArtistList artists={artists} chosen={chosen?.name} />
      <div className="min-w-0 flex-1">{page}</div>
    </div>
  );
}

function ArtistList({ artists, chosen }: { artists: LibraryArtist[]; chosen: string | undefined }) {
  const navigate = useUi((state) => state.navigate);
  const isPhone = useIsPhone();
  return (
    <section className="flex w-60 shrink-0 flex-col border-r border-line phone:w-full phone:border-0">
      <h1 className="px-5 pt-6 phone:px-4 phone:pt-1 pb-3 text-3xl font-bold tracking-tight">Artists</h1>
      <ListBox
        label="Artists"
        items={artists}
        chosenIndex={artists.findIndex(({ name }) => name === chosen)}
        onChoose={({ name }) => navigate({ view: 'artists', name })}
        rowHeight={isPhone ? 62 : 46}
        keyOf={({ name }) => name}
        className="px-2.5 phone:px-1.5"
        rowClassName={(isChosen) => `gap-3 rounded-lg px-2.5 ${isChosen ? 'bg-accent/22' : 'hover:bg-fill'}`}
      >
        {({ name, songs }) => (
          <>
            <Artwork artwork={songs.find((song) => song.artwork)?.artwork} size={44} isRound className="size-8 phone:size-11" />
            <span className="truncate">{name}</span>
          </>
        )}
      </ListBox>
    </section>
  );
}

function ArtistPage({ name, songs }: LibraryArtist) {
  const playTracks = usePlayer((state) => state.playTracks);
  const allAlbums = useLibrary((state) => state.albums);
  const albums = useMemo(() => sortAlbums(albumsWith(songs, allAlbums), 'year'), [songs, allAlbums]);
  const detail = [
    ...(albums.length > 0 ? [formatCount(albums.length, 'album')] : []),
    formatCount(songs.length, 'song'),
  ].join(', ');

  return (
    <Page label={name}>
      <PageHeader title={name} detail={detail}>
        <Button variant="primary" icon={Play} onClick={() => void playTracks(songs, { shuffle: false })}>
          Play
        </Button>
        <Button icon={Shuffle} onClick={() => void playTracks(songs, { shuffle: true })}>
          Shuffle
        </Button>
      </PageHeader>
      {albums.length > 0 && <AlbumGrid label={`Albums by ${name}`} items={albums} showYear />}
      <div className="pt-7">
        <TrackTable
          label={`Songs by ${name}`}
          tracks={songs}
          columns={COLUMNS}
          initialSort={{ column: 'album', direction: 'ascending' }}
          showArtwork
        />
      </div>
    </Page>
  );
}
