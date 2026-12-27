import type { DrmStatus } from '@shared/bridge';

/** `electron.components`, which only the castLabs build of Electron has. */
export interface ComponentUpdater {
  whenReady(): Promise<unknown>;
  status(): Record<string, { version?: string }>;
}

const WIDEVINE_ID = 'oimompecagnajdejgnnjijobebaeigek';
const DOWNLOAD_TIMEOUT_MS = 45_000;

/**
 * Makes Widevine ready, which Apple Music needs for full-length songs. It is
 * downloaded once, on the first start, and must be in place before the page
 * loads: MusicKit decides then whether it can play more than previews.
 */
export async function prepareDrm(components: ComponentUpdater | undefined): Promise<DrmStatus> {
  if (!components) {
    return {
      state: 'unavailable',
      reason: 'This copy of Electron has no Widevine. Run “npm install” again to get the castLabs build.',
    };
  }

  let timer: NodeJS.Timeout | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Timed out')), DOWNLOAD_TIMEOUT_MS);
    });
    await Promise.race([components.whenReady(), timeout]);
  } catch (error) {
    console.warn('Widevine could not be updated:', error);
  } finally {
    clearTimeout(timer);
  }

  // The updater can fail with an older version in place, or succeed without doing anything.
  const version = components.status()[WIDEVINE_ID]?.version;
  if (version) return { state: 'ready', version };
  return {
    state: 'unavailable',
    reason: 'Widevine could not be downloaded. Check your connection and restart Amethyst.',
  };
}
