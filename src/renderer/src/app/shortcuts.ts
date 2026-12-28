import { TEXT_SIZES, type TextSize } from '@shared/settings';
import { useEffect } from 'react';
import { flushSync } from 'react-dom';
import { matchesHotkey } from '@/plugins/hotkeys';
import { useApp } from './stores';

export const SEARCH_FIELD_ID = 'search-field';
const VOLUME_STEP = 0.05;

/** The keyboard shortcuts of iTunes for Windows, with a few from the web player. */
export function useShortcuts(): void {
  const { ui, player, haptics, plugins, settings, report } = useApp();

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
        // Caps Lock makes these capital letters.
        const key = event.key.toLowerCase();
        const size = textSizeFor(key, settings.getState().settings.appearance.textSize);
        if (size) return run(() => void settings.getState().update({ appearance: { textSize: size } }).catch(report));
        if (key === 'f' || key === 'k') {
          return run(() => {
            // The full-screen player covers the search field, and gives the focus back when it closes.
            flushSync(() => ui.getState().setNowPlayingOpen(false));
            focusSearch();
          });
        }
        if (plugins.getState().isAllowed && !ui.getState().dialog) {
          if (key === 'p' && !event.shiftKey) return run(() => ui.getState().openDialog({ type: 'commands' }));
          if (key === 'i' && event.shiftKey) return run(() => void plugins.getState().openDevTools());
        }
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
    /** Comes second, so that plugins cannot take over the app's own shortcuts. */
    const onPluginKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || ui.getState().dialog) return;
      const command = plugins.getState().commands.find(({ hotkey }) => hotkey && matchesHotkey(hotkey, event));
      if (!command) return;
      event.preventDefault();
      command.run();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keydown', onPluginKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keydown', onPluginKeyDown);
    };
  }, [ui, player, haptics, plugins, settings, report]);
}

/** The size that Ctrl with plus, minus or zero asks for. */
function textSizeFor(key: string, now: TextSize): TextSize | undefined {
  if (key === '0') return 'large';
  const step = key === '+' || key === '=' ? 1 : key === '-' ? -1 : 0;
  if (step === 0) return undefined;
  return TEXT_SIZES[Math.min(Math.max(TEXT_SIZES.indexOf(now) + step, 0), TEXT_SIZES.length - 1)];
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
