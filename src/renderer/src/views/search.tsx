import { Globe, Search, SearchX } from 'lucide-react';
import { useDeferredValue, useMemo } from 'react';
import type { Track } from '@shared/track';
import { useApp, useHasWebPlayer, useLibrary, useSession, useUi } from '@/app/stores';
import { Shelf } from '@/components/browse/shelf';
import { Centered } from '@/components/ui/centered';
import { SongSection } from '@/components/library/song-section';
import { Page } from '@/components/shell/page';
import { Button } from '@/components/ui/buttons';
import { EmptyState, Problem, SkeletonShelf } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';
import { matchesText } from '@/lib/library-filter';
import type { SearchPage } from '@/musickit/catalog';

/** Long enough for the next key press, short enough not to feel like waiting. */
const DEBOUNCE_MS = 220;
const COLUMNS = ['title', 'time', 'artist', 'album'] as const;
const FEW_SONGS = 5;
const TOP_RESULTS = 10;

export function SearchView() {
  const { catalog } = useApp();
  const term = useUi((state) => state.searchTerm).trim();
  const phase = useSession((state) => state.phase);
  const { data, error, isOutdated, reload } = useRemote(
    term && phase === 'ready' ? `search:${term.toLowerCase()}` : null,
    (signal) => catalog.search(term, signal),
    { keepPrevious: true, delayMs: DEBOUNCE_MS },
  );
  const mine = useLibraryMatches(term);

  if (!term) {
    return (
      <Centered>
        <EmptyState icon={Search} title={phase === 'setup' ? 'Search your library' : 'Search Apple Music and your library'}>
          Type the name of a song, an album or an artist.
        </EmptyState>
      </Centered>
    );
  }

  return (
    <Page label="Search results">
      <h1 className="truncate px-7 pt-6 pb-4 text-3xl font-bold tracking-tight">Results for “{term}”</h1>
      {mine.length > 0 && <SongSection title="In Your Library" tracks={mine} columns={COLUMNS} shownAtFirst={FEW_SONGS} />}
      {phase === 'setup' || phase === 'failed' ? (
        <OnlyLibrary term={term} hasMatches={mine.length > 0} />
      ) : error ? (
        <Centered>
          <Problem error={error} onRetry={reload} />
        </Centered>
      ) : data ? (
        <div aria-busy={isOutdated} className={`transition-opacity duration-300 ${isOutdated ? 'opacity-50' : ''}`}>
          <CatalogResults page={data} term={term} hasLibraryMatches={mine.length > 0} />
        </div>
      ) : (
        <SkeletonShelf />
      )}
    </Page>
  );
}

/** Without a connection of its own, the app can only search what is on this computer. */
function OnlyLibrary({ term, hasMatches }: { term: string; hasMatches: boolean }) {
  const navigate = useUi((state) => state.navigate);
  const hasWebPlayer = useHasWebPlayer();
  if (!hasWebPlayer) {
    if (hasMatches) return null;
    return (
      <Centered>
        <EmptyState icon={SearchX} title="Not in your library">
          None of your own songs match “{term}”.
        </EmptyState>
      </Centered>
    );
  }
  return (
    <Centered>
      <EmptyState
        icon={hasMatches ? Globe : SearchX}
        title={hasMatches ? 'Looking for more?' : 'Not in your library'}
        action={<Button onClick={() => navigate({ view: 'web' })}>Open Web Player</Button>}
      >
        {hasMatches ? '' : `None of your own songs match “${term}”. `}Apple Music has its own search in the web player.
      </EmptyState>
    </Centered>
  );
}

/** The library is on this computer, so its results appear with every key press. */
function useLibraryMatches(term: string): Track[] {
  const songs = useLibrary((state) => state.songs);
  const text = useDeferredValue(term);
  return useMemo(() => (text.length < 2 ? [] : songs.filter((song) => matchesText(song, text))), [songs, text]);
}

function CatalogResults({ page, term, hasLibraryMatches }: { page: SearchPage; term: string; hasLibraryMatches: boolean }) {
  const { songs, albums, artists, playlists, stations } = page;
  const shelves = [
    { title: 'Artists', items: artists },
    { title: 'Albums', items: albums },
    { title: 'Playlists', items: playlists },
    { title: 'Stations', items: stations },
  ].filter(({ items }) => items.length > 0);

  if (songs.length + shelves.length === 0) {
    if (hasLibraryMatches) return null;
    return (
      <Centered>
        <EmptyState icon={SearchX} title="No results">
          Nothing on Apple Music matches “{term}”. Check the spelling, or try fewer words.
        </EmptyState>
      </Centered>
    );
  }
  return (
    <>
      {songs.length > 0 && <SongSection title="Songs" tracks={songs} columns={COLUMNS} shownAtFirst={TOP_RESULTS} />}
      {shelves.map((shelf) => (
        <Shelf key={shelf.title} {...shelf} />
      ))}
    </>
  );
}
