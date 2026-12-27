import { useEffect } from 'react';
import { useApp } from './stores';

export const SEARCH_FIELD_ID = 'search-field';
const VOLUME_STEP = 0.05;

/** The keyboard shortcuts of iTunes for Windows, with a few from the web player. */
export function useShortcuts(): void {
  const { ui, player, haptics } = useApp();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // `STOP_SHORTCUT`, in case another program keeps Amethyst from having it everywhere.
      if (event.ctrlKey && event.shiftKey && event.key === 'F12') haptics.getState().stop();
      if (event.defaultPrevented) return;
      const command = event.ctrlKey || event.metaKey;
      const run = (work: () => void) => {
        event.preventDefault();
        work();
      };
      if (command && !event.altKey) {
        const { volume } = player.getState();
        if (event.key === 'f' || event.key === 'k') return run(focusSearch);
        if (event.key === ',') return run(() => ui.getState().openDialog({ type: 'settings' }));
        if (isTyping(event.target)) return;
        if (event.key === 'ArrowRight') return run(() => void player.getState().next());
        if (event.key === 'ArrowLeft') return run(() => void player.getState().previous());
        if (event.key === 'ArrowUp') return run(() => player.getState().setVolume(volume + VOLUME_STEP));
        if (event.key === 'ArrowDown') return run(() => player.getState().setVolume(volume - VOLUME_STEP));
        return;
      }
      if (event.altKey) {
        if (event.key === 'ArrowLeft') return run(() => ui.getState().back());
        if (event.key === 'ArrowRight') return run(() => ui.getState().forward());
        return;
      }
      if (event.key === ' ' && !isTyping(event.target) && !isControl(event.target)) {
        return run(() => void player.getState().toggle());
      }
      if (event.key === 'Escape') {
        const { dialog, isNowPlayingOpen, setNowPlayingOpen, drawer, closeDrawer } = ui.getState();
        // The browser closes the dialog, unless this event is taken away from it.
        if (dialog) return;
        if (isNowPlayingOpen) return run(() => setNowPlayingOpen(false));
        if (drawer) return run(closeDrawer);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ui, player, haptics]);
}

function focusSearch(): void {
  document.getElementById(SEARCH_FIELD_ID)?.focus();
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]');
}

/** Space already presses these. */
function isControl(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('button, a, [role="button"], [role="menuitem"], [role="option"], dialog') !== null;
}
