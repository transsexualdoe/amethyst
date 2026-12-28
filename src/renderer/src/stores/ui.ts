import { create } from 'zustand';
import type { Track } from '@shared/track';

export type Route =
  | { view: 'welcome' }
  /** Apple's own web player. */
  | { view: 'web' }
  | { view: 'listen-now' }
  | { view: 'browse'; genreId?: string }
  | { view: 'radio' }
  | { view: 'search' }
  /** Playlists made from what the listener plays. */
  | { view: 'mixes' }
  | { view: 'mix'; id: string }
  | { view: 'recently-added' }
  | { view: 'artists'; name?: string }
  | { view: 'albums' }
  | { view: 'songs' }
  /** Phones have pages in the place of the sidebar. */
  | { view: 'library' }
  | { view: 'playlists' }
  | { view: 'album'; id: string; source: 'catalog' | 'library' }
  | { view: 'artist'; id: string }
  | { view: 'playlist'; id: string; source: 'catalog' | 'library' | 'local' }
  /** A page that a plugin added. */
  | { view: 'plugin'; id: string };

export type Dialog =
  | { type: 'settings'; isAdvanced?: boolean }
  | { type: 'commands' }
  | { type: 'new-playlist'; tracks: readonly Track[] }
  | { type: 'rename-playlist'; id: string; name: string }
  | { type: 'delete-playlist'; id: string; name: string }
  /** For changes to Apple Music playlists that Apple does not let other apps make. */
  | { type: 'copy-playlist'; reason: 'rename' | 'delete' | 'remove-songs'; id: string; name: string };

export type MenuItem =
  | { type: 'separator' }
  | {
      type: 'action';
      label: string;
      run: () => void;
      isDisabled?: boolean;
      isDangerous?: boolean;
    }
  | { type: 'submenu'; label: string; items: MenuItem[] };

export interface Menu {
  x: number;
  y: number;
  items: MenuItem[];
}

export interface ToastOptions {
  text: string;
  tone?: 'info' | 'problem';
  action?: { label: string; run: () => void };
}

export interface Toast extends ToastOptions {
  id: number;
}

export type Drawer = 'queue' | 'lyrics' | 'haptics';

interface HistoryEntry {
  /** Tells visits to the same page apart, so each keeps its own scroll position. */
  key: number;
  route: Route;
}

export interface UiState {
  route: Route;
  visit: number;
  canGoBack: boolean;
  canGoForward: boolean;
  searchTerm: string;
  drawer: Drawer | null;
  isNowPlayingOpen: boolean;
  dialog: Dialog | null;
  menu: Menu | null;
  toasts: readonly Toast[];

  navigate(route: Route): void;
  back(): void;
  forward(): void;
  setSearchTerm(term: string): void;
  toggleDrawer(drawer: Drawer): void;
  closeDrawer(): void;
  setNowPlayingOpen(isOpen: boolean): void;
  openDialog(dialog: Dialog): void;
  closeDialog(): void;
  openMenu(menu: Menu): void;
  closeMenu(): void;
  toast(toast: ToastOptions): void;
  dismissToast(id: number): void;
}

const MAX_HISTORY = 100;
const TOAST_MS = 4_500;
/** Long enough to read the text and reach for the button. */
const ACTION_TOAST_MS = 9_000;

export function createUiStore(first: Route = { view: 'listen-now' }) {
  let nextId = 1;
  let history: HistoryEntry[] = [{ key: 0, route: first }];
  let position = 0;

  return create<UiState>()((set, get) => {
    const show = (index: number) => {
      const entry = history[index];
      if (!entry) return;
      position = index;
      set({
        route: entry.route,
        visit: entry.key,
        canGoBack: index > 0,
        canGoForward: index < history.length - 1,
        isNowPlayingOpen: false,
        menu: null,
      });
    };

    return {
      route: history[0]!.route,
      visit: 0,
      canGoBack: false,
      canGoForward: false,
      searchTerm: '',
      drawer: null,
      isNowPlayingOpen: false,
      dialog: null,
      menu: null,
      toasts: [],

      navigate(route) {
        if (isSameRoute(route, get().route)) return set({ isNowPlayingOpen: false, menu: null });
        history = [...history.slice(0, position + 1), { key: nextId++, route }].slice(-MAX_HISTORY);
        show(history.length - 1);
      },
      back: () => show(position - 1),
      forward: () => show(position + 1),

      setSearchTerm: (searchTerm) => set({ searchTerm }),
      toggleDrawer: (drawer) => set((state) => ({ drawer: state.drawer === drawer ? null : drawer })),
      closeDrawer: () => set({ drawer: null }),
      setNowPlayingOpen: (isNowPlayingOpen) => set({ isNowPlayingOpen }),
      openDialog: (dialog) => set({ dialog, menu: null }),
      closeDialog: () => set({ dialog: null }),
      openMenu: (menu) => set({ menu }),
      closeMenu: () => set({ menu: null }),

      toast(options) {
        const id = nextId++;
        const others = get().toasts.filter(({ text }) => text !== options.text);
        set({ toasts: [...others, { ...options, id }] });
        setTimeout(() => get().dismissToast(id), options.action ? ACTION_TOAST_MS : TOAST_MS);
      },
      dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
    };
  });
}

function isSameRoute(a: Route, b: Route): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Route>;
  return [...keys].every((key) => a[key] === b[key]);
}
