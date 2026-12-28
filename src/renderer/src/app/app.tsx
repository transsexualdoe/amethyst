import { PhoneShell } from '@/components/phone/phone-shell';
import { Drawer } from '@/components/player/drawer';
import { NowPlaying } from '@/components/player/now-playing';
import { PlaybackBar } from '@/components/player/playback-bar';
import { Ambient } from '@/components/shell/ambient';
import { Dialogs } from '@/components/shell/dialogs';
import { MainView } from '@/components/shell/main-view';
import { Sidebar } from '@/components/shell/sidebar';
import { ContextMenu } from '@/components/ui/context-menu';
import { Toasts } from '@/components/ui/toasts';
import { WebPlayerView } from '@/components/web-player/web-player-view';
import { useIsPhone, usePlayer, useUi } from './stores';
import { useShortcuts } from './shortcuts';

export function AppWindow() {
  useShortcuts();
  const isPhone = useIsPhone();
  return (
    <>
      <Ambient />
      {isPhone ? <PhoneShell /> : <Shell />}
      <Dialogs />
      <ContextMenu />
      <Toasts />
    </>
  );
}

function Shell() {
  const hasSong = usePlayer((state) => state.current !== null);
  const isCovered = useUi((state) => state.isNowPlayingOpen) && hasSong;
  return (
    <>
      <div inert={isCovered} className="flex h-full">
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <PlaybackBar />
          <div className="flex min-h-0 flex-1">
            <main className="relative min-w-0 flex-1 bg-canvas/45">
              <MainView />
              <WebPlayerView />
            </main>
            <Drawer />
          </div>
        </div>
      </div>
      <NowPlaying />
    </>
  );
}
