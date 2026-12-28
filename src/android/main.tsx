import '@fontsource-variable/inter';
import './app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppWindow } from '@/app/app';
import { createStores } from '@/app/create-stores';
import { AppContext, createApp } from '@/app/stores';
import { goBack } from './back';
import { startAndroidApp } from './bridge';
import { connectDevice } from './device';
import { FolderPicker, pickFolders } from './folder-picker';
import { Host, type HostPort } from './host';
import { showOnLockScreen } from './lock-screen';
import { NativeAudio } from './native-audio';

declare global {
  interface Window {
    amethystHost: HostPort;
    /** What the Android app asks the page. See `Page.kt`. */
    amethystPhone?: {
      back(): boolean;
      save(): void;
      coverOf(id: string): { path: string; isInside: boolean } | null;
    };
  }
}

const host = new Host(window.amethystHost);
connectDevice({
  host,
  readFile: async (path, start, end) => {
    const response = await fetch(`/native/file?${new URLSearchParams({ path, start: `${start}`, end: `${end}` })}`);
    if (!response.ok) throw new Error(`“${path}” cannot be read.`);
    return response.arrayBuffer();
  },
});

const { bridge, songAt, songExists, coverOf, settled } = await startAndroidApp(host, { pickFolders });
const app = createApp(
  createStores(await bridge.bootstrap(), bridge, {
    audio: new NativeAudio(host, songAt),
    fileExists: songExists,
    showOnMediaControls: (players) => showOnLockScreen(host, players),
  }),
);

window.amethystPhone = {
  back: () => goBack(app.ui),
  save: () => void settled(),
  coverOf,
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppContext value={app}>
      <AppWindow />
      <FolderPicker onOpenPermissions={() => host.send('app.permissions')} />
    </AppContext>
  </StrictMode>,
);

void app.session.getState().connect(null);
// New songs may have come since the last time.
void bridge.rescanMusic().catch(app.report);
