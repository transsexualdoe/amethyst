import { createContext, use } from 'react';
import { useStore } from 'zustand';
import type { HapticsState } from '@/haptics/store';
import type { PluginsState } from '@/plugins/store';
import type { FilesState } from '@/stores/files';
import type { LibraryState } from '@/stores/library';
import type { ListeningState } from '@/stores/listening';
import type { PlayerState } from '@/stores/player';
import type { PlaylistsState } from '@/stores/playlists';
import type { SessionState } from '@/stores/session';
import type { SettingsState } from '@/stores/settings';
import type { UiState } from '@/stores/ui';
import type { ViewPrefsState } from '@/stores/view-prefs';
import { type Actions, createActions } from './actions';
import type { Stores } from './create-stores';

export interface App extends Stores {
  actions: Actions;
}

export function createApp(stores: Stores): App {
  return { ...stores, actions: createActions(stores) };
}

export const AppContext = createContext<App | null>(null);

export function useApp(): App {
  const app = use(AppContext);
  if (!app) throw new Error('Components need an <AppContext> around them');
  return app;
}

export const useActions = (): Actions => useApp().actions;

type Selector<S> = <T>(selector: (state: S) => T) => T;

export const useUi: Selector<UiState> = (selector) => useStore(useApp().ui, selector);
export const useViewPrefs: Selector<ViewPrefsState> = (selector) => useStore(useApp().viewPrefs, selector);
export const useLibrary: Selector<LibraryState> = (selector) => useStore(useApp().library, selector);
export const useListening: Selector<ListeningState> = (selector) => useStore(useApp().listening, selector);
export const useFiles: Selector<FilesState> = (selector) => useStore(useApp().files, selector);
export const useSession: Selector<SessionState> = (selector) => useStore(useApp().session, selector);
export const usePlaylists: Selector<PlaylistsState> = (selector) => useStore(useApp().playlists, selector);
export const useSettings: Selector<SettingsState> = (selector) => useStore(useApp().settings, selector);
/** Phones have a layout of their own. It goes by the system, so that a small window on a PC keeps its own. */
export const useIsPhone = (): boolean => useSettings((state) => state.platform === 'android');
/** For texts that name the device. */
export const useDevice = (): 'PC' | 'phone' => (useIsPhone() ? 'phone' : 'PC');
/** Whether the listener wants Apple's web player. */
export const useHasWebPlayer = (): boolean => useSettings((state) => state.settings.webPlayer.enabled);
export const useHaptics: Selector<HapticsState> = (selector) => useStore(useApp().haptics, selector);
export const usePlugins: Selector<PluginsState> = (selector) => useStore(useApp().plugins, selector);
export const usePlayer: Selector<PlayerState> = (selector) => useStore(useApp().player, selector);
