import {
  ChevronLeft,
  ChevronRight,
  CircleUserRound,
  Clock,
  Compass,
  Disc3,
  Globe,
  HardDrive,
  House,
  ListMusic,
  type LucideIcon,
  MicVocal,
  Music,
  Plus,
  Puzzle,
  Radio,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { playlistActionsMenu } from '@/app/menus';
import { SEARCH_FIELD_ID } from '@/app/shortcuts';
import {
  useActions,
  useApp,
  useFiles,
  useHasWebPlayer,
  useLibrary,
  usePlaylists,
  usePlugins,
  useSession,
  useSettings,
  useUi,
} from '@/app/stores';
import { StopDevicesBar } from '@/components/haptics/stop-devices';
import { PresenceDot } from '@/components/settings/presence-status';
import { IconButton } from '@/components/ui/buttons';
import { formatCount } from '@/lib/format';
import type { Route } from '@/stores/ui';
import { Gem } from './gem';

const WEB_PLAYER: NavItem = { route: { view: 'web' }, label: 'Apple Music', icon: Globe };

/** These need a developer token. */
const DISCOVER: NavItem[] = [
  { route: { view: 'listen-now' }, label: 'Listen Now', icon: House },
  { route: { view: 'browse' }, label: 'Browse', icon: Compass },
  { route: { view: 'radio' }, label: 'Radio', icon: Radio },
];

const LIBRARY: NavItem[] = [
  { route: { view: 'mixes' }, label: 'Your Mixes', icon: Sparkles },
  { route: { view: 'recently-added' }, label: 'Recently Added', icon: Clock },
  { route: { view: 'artists' }, label: 'Artists', icon: MicVocal },
  { route: { view: 'albums' }, label: 'Albums', icon: Disc3 },
  { route: { view: 'songs' }, label: 'Songs', icon: Music },
];

interface NavItem {
  route: Route;
  label: string;
  icon: LucideIcon;
}

export function Sidebar() {
  const canGoBack = useUi((state) => state.canGoBack);
  const canGoForward = useUi((state) => state.canGoForward);
  const back = useUi((state) => state.back);
  const forward = useUi((state) => state.forward);
  const isMac = useSettings((state) => state.platform === 'darwin');
  const hasToken = useSettings((state) => state.developerToken !== null);
  const hasWebPlayer = useHasWebPlayer();
  const pluginPages = usePlugins((state) => state.pages);
  // Beside the pages of a developer token, Apple's own page needs another name.
  const webPlayer = hasToken ? { ...WEB_PLAYER, label: 'Web Player' } : WEB_PLAYER;
  const fromApple = [...(hasToken ? DISCOVER : []), ...(hasWebPlayer ? [webPlayer] : [])];

  return (
    <aside className="glass z-20 flex w-(--sidebar-width) shrink-0 flex-col border-r border-line">
      <div className={`drag-window flex h-12 shrink-0 items-center gap-2 pr-2 ${isMac ? 'pl-20' : 'pl-4'}`}>
        {!isMac && (
          <>
            <Gem />
            <span className="font-semibold tracking-tight">Amethyst</span>
          </>
        )}
        <span className="flex-1" />
        <IconButton icon={ChevronLeft} label="Back" disabled={!canGoBack} onClick={back} />
        <IconButton icon={ChevronRight} label="Forward" disabled={!canGoForward} onClick={forward} className="-ml-1.5" />
      </div>
      <SearchField />
      <nav aria-label="Main" className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {fromApple.length > 0 && (
          <Group title={hasToken ? 'Apple Music' : undefined}>
            {fromApple.map((item) => (
              <NavButton key={item.label} {...item} />
            ))}
          </Group>
        )}
        <Group title="Library">
          {LIBRARY.map((item) => (
            <NavButton key={item.label} {...item} />
          ))}
        </Group>
        {pluginPages.length > 0 && (
          <Group title="Plugins">
            {pluginPages.map(({ key, name }) => (
              <NavButton key={key} route={{ view: 'plugin', id: key }} label={name} icon={Puzzle} />
            ))}
          </Group>
        )}
        <Playlists />
      </nav>
      <LibraryProgress />
      <StopDevicesBar />
      <Footer />
    </aside>
  );
}

function SearchField() {
  const term = useUi((state) => state.searchTerm);
  const setTerm = useUi((state) => state.setSearchTerm);
  const navigate = useUi((state) => state.navigate);

  return (
    <div className="relative mx-2.5 mb-2">
      <Search size={14} aria-hidden className="absolute top-1/2 left-2.5 -translate-y-1/2 text-faint" />
      <input
        id={SEARCH_FIELD_ID}
        type="text"
        role="searchbox"
        aria-label="Search"
        placeholder="Search"
        spellCheck={false}
        value={term}
        onFocus={() => navigate({ view: 'search' })}
        onChange={(event) => {
          setTerm(event.target.value);
          navigate({ view: 'search' });
        }}
        onKeyDown={(event) => event.key === 'Escape' && (term ? setTerm('') : event.currentTarget.blur())}
        className="h-7.5 w-full rounded-lg border border-line bg-black/25 pr-7 pl-8 transition outline-none placeholder:text-faint focus:border-accent focus:ring-3 focus:ring-accent/25"
      />
      {term && (
        <button
          type="button"
          aria-label="Clear the search"
          onClick={() => setTerm('')}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full p-1 text-dim hover:text-ink"
        >
          <X size={12} aria-hidden />
        </button>
      )}
    </div>
  );
}

function Group({ title, action, children }: { title?: string | undefined; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-3">
      {title && (
        <div className="flex h-6 items-center justify-between pr-0.5 pl-2.5">
          <h2 className="text-xs font-semibold text-faint">{title}</h2>
          {action}
        </div>
      )}
      <ul>{children}</ul>
    </section>
  );
}

interface NavButtonProps extends NavItem {
  onContextMenu?: (x: number, y: number) => void;
  /** Small symbol on the right. */
  mark?: ReactNode;
}

function NavButton({ route, label, icon: Icon, onContextMenu, mark }: NavButtonProps) {
  const navigate = useUi((state) => state.navigate);
  const isOpen = useUi(
    ({ route: open }) =>
      open.view === route.view && ('id' in route ? 'id' in open && open.id === route.id : !('id' in open)),
  );

  return (
    <li>
      <button
        type="button"
        aria-current={isOpen ? 'page' : undefined}
        onClick={() => navigate(route)}
        onContextMenu={(event) => {
          event.preventDefault();
          onContextMenu?.(event.clientX, event.clientY);
        }}
        className={`flex h-7.5 w-full items-center gap-2.5 rounded-lg px-2.5 text-left transition ${
          isOpen ? 'bg-accent/22 font-medium text-ink' : 'text-ink/85 hover:bg-fill'
        }`}
      >
        <Icon size={16} aria-hidden className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {mark}
      </button>
    </li>
  );
}

function Playlists() {
  const app = useApp();
  const local = usePlaylists((state) => state.local);
  const apple = useLibrary((state) => state.playlists);
  const openDialog = useUi((state) => state.openDialog);

  const add = (
    <IconButton
      icon={Plus}
      label="New playlist"
      size={14}
      onClick={() => openDialog({ type: 'new-playlist', tracks: [] })}
      className="p-1"
    />
  );
  const openMenu = (playlist: { source: 'local' | 'library'; id: string; name: string }) => (x: number, y: number) =>
    app.ui.getState().openMenu({ x, y, items: playlistActionsMenu(app, playlist) });

  return (
    <Group title="Playlists" action={add}>
      {local.map(({ id, name }) => (
        <NavButton
          key={id}
          route={{ view: 'playlist', id, source: 'local' }}
          label={name}
          icon={ListMusic}
          onContextMenu={openMenu({ source: 'local', id, name })}
          mark={
            <span title="Kept on this PC">
              <HardDrive size={12} className="text-faint" aria-label="Kept on this PC" />
            </span>
          }
        />
      ))}
      {apple.map(({ id, title }) => (
        <NavButton
          key={id}
          route={{ view: 'playlist', id, source: 'library' }}
          label={title}
          icon={ListMusic}
          onContextMenu={openMenu({ source: 'library', id, name: title })}
        />
      ))}
      {local.length + apple.length === 0 && <li className="px-2.5 py-1 text-sm text-faint">No playlists yet</li>}
    </Group>
  );
}

/** Loading a big library takes a while the first time. */
function LibraryProgress() {
  const status = useLibrary((state) => state.status);
  const progress = useLibrary((state) => state.progress);
  const scan = useFiles((state) => state.scan);
  // Looking through folders without news is over in a moment.
  const files = scan && scan.total > 0 ? { loaded: scan.done, total: scan.total } : null;
  const shown = status === 'loading' && progress ? progress : files;
  if (!shown) return null;
  const { loaded, total } = shown;
  return (
    <div className="px-4 py-2 text-xs text-dim" role="status">
      <p>{total ? `Loading ${loaded} of ${formatCount(total, 'song')}` : `Loading ${formatCount(loaded, 'song')}`}</p>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-fill-strong">
        <div
          className="h-full rounded-full bg-accent transition-[width] duration-300"
          style={{ width: total ? `${(loaded / total) * 100}%` : '30%' }}
        />
      </div>
    </div>
  );
}

function Footer() {
  const openDialog = useUi((state) => state.openDialog);
  const hasToken = useSettings((state) => state.developerToken !== null);

  return (
    <footer className="border-t border-line p-2">
      {hasToken && <Account />}
      <button
        type="button"
        onClick={() => openDialog({ type: 'settings' })}
        className="flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-left transition hover:bg-fill"
      >
        <Settings size={17} aria-hidden className="shrink-0 text-accent" />
        <span className="min-w-0 flex-1 truncate">Settings</span>
        <PresenceDot />
      </button>
    </footer>
  );
}

/** Who is signed in with the developer token. */
function Account() {
  const actions = useActions();
  const isSignedIn = useSession((state) => state.isSignedIn);
  const isSigningIn = useSession((state) => state.isSigningIn);
  const isReady = useSession((state) => state.phase === 'ready');
  const hasSubscription = useSession((state) => state.hasSubscription);
  const openDialog = useUi((state) => state.openDialog);
  const [title, detail, onClick]: [string, string, () => void] = isSignedIn
    ? ['Apple Music', hasSubscription === false ? 'No subscription' : 'Signed in', () => openDialog({ type: 'settings' })]
    : [isSigningIn ? 'Signing in…' : 'Sign In', 'Playing previews only', () => void actions.signIn()];

  return (
    <button
      type="button"
      onClick={onClick}
      // There is nothing to sign in to before Apple Music has answered.
      disabled={isSigningIn || (!isSignedIn && !isReady)}
      className="flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition hover:bg-fill disabled:opacity-60"
    >
      <CircleUserRound size={24} strokeWidth={1.5} aria-hidden className="shrink-0 text-accent-ink" />
      <span className="min-w-0">
        <span className="block truncate font-medium">{title}</span>
        <span className="block truncate text-xs text-faint">{detail}</span>
      </span>
    </button>
  );
}

