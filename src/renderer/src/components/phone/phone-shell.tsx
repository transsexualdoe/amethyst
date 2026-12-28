import { ChevronLeft, LibraryBig, ListMusic, type LucideIcon, Music, Play, Search, Pause, FastForward } from 'lucide-react';
import { usePlayer, useUi } from '@/app/stores';
import { MainView } from '@/components/shell/main-view';
import { SearchField } from '@/components/shell/search-field';
import { Artwork } from '@/components/ui/artwork';
import { IconButton } from '@/components/ui/buttons';
import { usePlaybackTime } from '@/hooks/use-playback-time';
import type { Route } from '@/stores/ui';
import { PhonePlayer } from './phone-player';
import { ScanProgress } from './scan-progress';

interface Tab {
  route: Route;
  label: string;
  icon: LucideIcon;
  /** The other pages that belong to it. */
  pages: Route['view'][];
}

const TABS: Tab[] = [
  {
    route: { view: 'library' },
    label: 'Library',
    icon: LibraryBig,
    pages: ['recently-added', 'artists', 'albums', 'album', 'artist', 'welcome'],
  },
  { route: { view: 'songs' }, label: 'Songs', icon: Music, pages: [] },
  { route: { view: 'playlists' }, label: 'Playlists', icon: ListMusic, pages: ['playlist'] },
  { route: { view: 'search' }, label: 'Search', icon: Search, pages: [] },
];

/** The app on a phone: one page at a time, with the song that plays and the tabs below it. */
export function PhoneShell() {
  const hasSong = usePlayer((state) => state.current !== null);
  const isCovered = useUi((state) => state.isNowPlayingOpen) && hasSong;
  const isSearching = useUi((state) => state.route.view === 'search');
  return (
    <>
      <div inert={isCovered} className="flex h-full flex-col">
        <div className="h-(--inset-top) shrink-0" />
        <BackBar />
        {isSearching && <SearchField />}
        <main className="relative min-h-0 flex-1">
          <MainView />
        </main>
        <ScanProgress />
        <div className="glass shrink-0 border-t border-line pb-(--inset-bottom)">
          {hasSong && <MiniPlayer />}
          <TabBar />
        </div>
      </div>
      <PhonePlayer />
    </>
  );
}

/** Above pages that were opened from another one. */
function BackBar() {
  const isTab = useUi(({ route }) => route.view === 'welcome' || TABS.some((tab) => tab.route.view === route.view));
  const canGoBack = useUi((state) => state.canGoBack);
  const back = useUi((state) => state.back);
  const navigate = useUi((state) => state.navigate);
  if (isTab) return null;
  return (
    <div className="flex h-12 shrink-0 items-center px-1">
      <IconButton icon={ChevronLeft} label="Back" size={26} onClick={canGoBack ? back : () => navigate({ view: 'library' })} />
    </div>
  );
}

function TabBar() {
  const view = useUi((state) => state.route.view);
  const navigate = useUi((state) => state.navigate);
  return (
    <nav aria-label="Main" className="flex h-15">
      {TABS.map(({ route, label, icon: Icon, pages }) => {
        const isOpen = view === route.view || pages.includes(view);
        return (
          <button
            key={label}
            type="button"
            aria-current={isOpen ? 'page' : undefined}
            onClick={() => navigate(route)}
            className={`flex flex-1 flex-col items-center justify-center gap-1 text-2xs font-medium transition ${
              isOpen ? 'text-accent-ink' : 'text-faint active:text-ink'
            }`}
          >
            <Icon size={23} strokeWidth={isOpen ? 2.2 : 1.8} aria-hidden />
            {label}
          </button>
        );
      })}
    </nav>
  );
}

function MiniPlayer() {
  const track = usePlayer((state) => state.current!.track);
  const isRunning = usePlayer((state) => state.status === 'playing' || state.status === 'loading');
  const toggle = usePlayer((state) => state.toggle);
  const next = usePlayer((state) => state.next);
  const openPlayer = useUi((state) => state.setNowPlayingOpen);
  return (
    <section aria-label="Now playing" className="relative flex h-16 items-center border-b border-line pr-1.5">
      <button
        type="button"
        aria-label={`Open the player: ${track.title} by ${track.artist}`}
        onClick={() => openPlayer(true)}
        className="flex h-full min-w-0 flex-1 items-center gap-3 pl-3 text-left active:bg-fill"
      >
        <Artwork artwork={track.artwork} size={46} className="size-11.5 rounded-lg" />
        <span className="min-w-0">
          <span className="block truncate font-semibold">{track.title}</span>
          <span className="block truncate text-sm text-dim">{track.artist}</span>
        </span>
      </button>
      <IconButton
        icon={isRunning ? Pause : Play}
        label={isRunning ? 'Pause' : 'Play'}
        size={26}
        isFilled
        onClick={() => void toggle()}
        className="text-ink"
      />
      <IconButton icon={FastForward} label="Next" size={26} isFilled onClick={() => void next()} className="text-ink" />
      <Progress />
    </section>
  );
}

function Progress() {
  const seconds = usePlaybackTime();
  const durationMs = usePlayer((state) => state.durationMs);
  const share = durationMs > 0 ? Math.min((seconds * 1_000) / durationMs, 1) : 0;
  return (
    <div aria-hidden className="absolute inset-x-0 -bottom-px h-0.5">
      <div className="h-full origin-left bg-accent" style={{ transform: `scaleX(${share})` }} />
    </div>
  );
}
