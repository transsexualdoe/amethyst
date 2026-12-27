import { musicError } from './errors';
import type { MusicKitGlobal } from './types';

/** Apple requires MusicKit to be loaded from its own server, never bundled. */
const SCRIPT_URL = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
const TIMEOUT_MS = 20_000;

let loading: Promise<MusicKitGlobal> | null = null;

export function loadMusicKit(): Promise<MusicKitGlobal> {
  loading ??= addScript().catch((error: unknown) => {
    // Lets “Try Again” start over.
    loading = null;
    throw error;
  });
  return loading;
}

function addScript(): Promise<MusicKitGlobal> {
  return new Promise((resolve, reject) => {
    if (window.MusicKit) {
      resolve(window.MusicKit);
      return;
    }
    const script = document.createElement('script');
    const finish = () => {
      clearTimeout(timer);
      document.removeEventListener('musickitloaded', finish);
      if (window.MusicKit) {
        resolve(window.MusicKit);
        return;
      }
      script.remove();
      reject(musicError('offline'));
    };
    const timer = setTimeout(finish, TIMEOUT_MS);
    // MusicKit sends this event when its API is ready to use.
    document.addEventListener('musickitloaded', finish);
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = finish;
    document.head.append(script);
  });
}
