import { create, useStore } from 'zustand';
import type { PhoneLibrary } from '@shared/phone';
import { getLibrary, hasAccess, pair, tellHeard } from './api';
import { PhonePlayer } from './player';

interface Connection {
  library: PhoneLibrary | null;
  busy: boolean;
  error: string;
}

const offline = 'Can’t reach your PC. Make sure Amethyst is open and both devices are on the same Wi-Fi.';
export const useConnection = create<Connection>(() => ({ library: null, busy: true, error: '' }));
export const player = new PhonePlayer(
  document.querySelector('audio')!, navigator.mediaSession, checkAccess, ({ id }, event) => void tellHeard(id, event),
);
type Playback = ReturnType<typeof player.state.getState>;
export const usePlayback = <T>(select: (state: Playback) => T) => useStore(player.state, select);
let generation = 0;

function disconnect(error: string) {
  generation++;
  player.clear();
  useConnection.setState({ library: null, busy: false, error });
}

export async function refresh(code = ''): Promise<void> {
  const request = ++generation;
  useConnection.setState({ busy: true, error: '' });
  try {
    // Scanning a second time on the same phone shouldn't create another entry.
    let library = await getLibrary();
    if (request !== generation) return;
    if (!library && code) {
      if (!await pair(code)) {
        disconnect('That code is wrong or has expired. Try the new code on your PC.');
        return;
      }
      library = await getLibrary();
    }
    if (request !== generation) return;
    if (library) useConnection.setState({ library, busy: false });
    else disconnect(code ? 'Allow cookies for this site and try a new code.' : '');
  } catch {
    if (request === generation) useConnection.setState({ busy: false, error: offline });
  }
}

/** Audio errors hide HTTP status. Check before skipping other songs in the queue. */
export async function checkAccess(): Promise<boolean> {
  const request = generation;
  try {
    const allowed = await hasAccess();
    if (!allowed && request === generation) disconnect('This phone was removed. Enter a new code to pair it again.');
    return allowed;
  } catch {
    return false;
  }
}
