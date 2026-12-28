import { useHasWebPlayer, useIsPhone, useSession, useUi } from '@/app/stores';
import { Centered } from '@/components/ui/centered';
import { ConnectionProblem } from './connection-problem';
import { Setup } from '@/components/settings/setup';
import { Spinner } from '@/components/ui/feedback';
import { WebPlayerOff } from '@/components/web-player/web-player-off';
import type { Route } from '@/stores/ui';
import { AlbumView } from '@/views/album';
import { AlbumsView } from '@/views/albums';
import { ArtistView } from '@/views/artist';
import { ArtistsView } from '@/views/artists';
import { BrowseView } from '@/views/browse';
import { ListenNowView } from '@/views/listen-now';
import { MixView } from '@/views/mix';
import { MixesView } from '@/views/mixes';
import { PhoneLibraryView } from '@/views/phone/library';
import { PhonePlaylistsView } from '@/views/phone/playlists';
import { PhoneSongsView } from '@/views/phone/songs';
import { PlaylistView } from '@/views/playlist';
import { PluginView } from '@/views/plugin';
import { RadioView } from '@/views/radio';
import { RecentlyAddedView } from '@/views/recently-added';
import { SearchView } from '@/views/search';
import { SongsView } from '@/views/songs';
import { WelcomeView } from '@/views/welcome';

export function MainView() {
  const phase = useSession((state) => state.phase);
  const route = useUi((state) => state.route);
  const visit = useUi((state) => state.visit);

  if (needsAppleMusic(route) && phase === 'setup') return <Setup />;
  if (needsAppleMusic(route) && phase === 'failed') return <ConnectionProblem />;
  if (needsAppleMusic(route) && phase !== 'ready') {
    return (
      <Centered>
        <div className="m-auto animate-[fade_200ms_300ms_backwards]">
          <Spinner size={24} label="Connecting to Apple Music" />
        </div>
      </Centered>
    );
  }
  // Moving between artists keeps the list on the left where it is.
  const key = route.view === 'artists' ? 'artists' : visit;
  return <View key={key} route={route} />;
}

/** Whether a page can show nothing without a connection through a developer token. */
function needsAppleMusic(route: Route): boolean {
  switch (route.view) {
    case 'listen-now':
    case 'browse':
    case 'radio':
    case 'artist':
      return true;
    case 'album':
    case 'playlist':
      return route.source === 'catalog';
    default:
      return false;
  }
}

/** `WebPlayerView` lies over this page, and stays when another one opens. */
function WebView() {
  return useHasWebPlayer() ? null : <WebPlayerOff />;
}

function View({ route }: { route: Route }) {
  const isPhone = useIsPhone();
  switch (route.view) {
    case 'welcome':
      return <WelcomeView />;
    case 'web':
      return <WebView />;
    case 'listen-now':
      return <ListenNowView />;
    case 'browse':
      return <BrowseView genreId={route.genreId} />;
    case 'radio':
      return <RadioView />;
    case 'search':
      return <SearchView />;
    case 'mixes':
      return <MixesView />;
    case 'mix':
      return <MixView id={route.id} />;
    case 'recently-added':
      return <RecentlyAddedView />;
    case 'artists':
      return <ArtistsView name={route.name} />;
    case 'albums':
      return <AlbumsView />;
    case 'songs':
      return isPhone ? <PhoneSongsView /> : <SongsView />;
    case 'library':
      return <PhoneLibraryView />;
    case 'playlists':
      return <PhonePlaylistsView />;
    case 'album':
      return <AlbumView id={route.id} source={route.source} />;
    case 'artist':
      return <ArtistView id={route.id} />;
    case 'playlist':
      return <PlaylistView id={route.id} source={route.source} />;
    case 'plugin':
      return <PluginView id={route.id} />;
  }
}
