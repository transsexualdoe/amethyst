import type { StoreApi } from 'zustand';
import type { UiState } from '@/stores/ui';

/** What the phone's back button does. `false` if there is nothing to go back from. */
export function goBack(ui: StoreApi<UiState>, page: ParentNode = document): boolean {
  const { menu, drawer, isNowPlayingOpen, canGoBack, closeMenu, closeDrawer, setNowPlayingOpen, back } = ui.getState();
  if (menu) {
    closeMenu();
    return true;
  }
  // The last one opened lies on top. It gets what the Escape key would send it.
  const dialog = [...page.querySelectorAll('dialog[open]')].at(-1);
  if (dialog) {
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    return true;
  }
  if (isNowPlayingOpen) {
    if (drawer) closeDrawer();
    else setNowPlayingOpen(false);
    return true;
  }
  if (canGoBack) back();
  return canGoBack;
}
