import { create } from 'zustand';
import { inspectDeveloperToken } from '@shared/developer-token';
import { musicError, toMusicError } from '@/musickit/errors';
import type { PlayerController } from '@/musickit/player';
import type { MusicKitGlobal, MusicKitInstance } from '@/musickit/types';

export interface SessionState {
  /** `setup` asks for a developer token; `failed` offers to try again. */
  phase: 'starting' | 'setup' | 'connecting' | 'ready' | 'failed';
  /** Why `setup` or `failed` is shown, in a sentence. */
  problem: string | null;
  isSignedIn: boolean;
  isSigningIn: boolean;
  /** `null` until Apple has answered. */
  hasSubscription: boolean | null;
  storefront: string;

  connect(developerToken: string | null): Promise<void>;
  signIn(): Promise<void>;
  signOut(): Promise<void>;
}

interface SessionOptions {
  player: PlayerController;
  loadMusicKit: () => Promise<MusicKitGlobal>;
  appVersion: string;
  onConnected?: (music: MusicKitInstance) => void;
  onSignedIn: () => void;
  onSignedOut: () => void;
}

const ACCOUNT_EVENTS = ['authorizationStatusDidChange', 'storefrontIdentifierDidChange'];

export function createSessionStore(options: SessionOptions) {
  const { player } = options;
  let music: MusicKitInstance | null = null;
  let knownAccount: boolean | null = null;

  return create<SessionState>()((set) => {
    /** Copies who is signed in from MusicKit, and announces changes once. */
    const syncAccount = () => {
      if (!music) return;
      const { isAuthorized, storefrontId } = music;
      set({ isSignedIn: isAuthorized, storefront: storefrontId });
      if (isAuthorized === knownAccount) return;
      knownAccount = isAuthorized;
      set({ hasSubscription: null });
      if (!isAuthorized) {
        options.onSignedOut();
        return;
      }
      options.onSignedIn();
      music
        .me()
        .then((account) => set({ hasSubscription: account?.subscription?.active ?? null }))
        .catch(() => undefined);
    };

    return {
      phase: 'starting',
      problem: null,
      isSignedIn: false,
      isSigningIn: false,
      hasSubscription: null,
      storefront: 'us',

      async connect(developerToken) {
        if (!developerToken) {
          set({ phase: 'setup', problem: null });
          return;
        }
        const report = inspectDeveloperToken(developerToken, Date.now(), window.location.origin);
        if (!report.usable) {
          set({ phase: 'setup', problem: report.message });
          return;
        }

        set({ phase: 'connecting', problem: null });
        try {
          const kit = await options.loadMusicKit();
          music = await kit.configure({
            developerToken,
            app: { name: 'Amethyst', build: options.appVersion },
            suppressErrorDialog: true,
            // Without this, MusicKit rounds the time to whole seconds.
            features: ['player-accurate-timing'],
          });
          await checkToken(music);
        } catch (error) {
          const { code, message } = toMusicError(error);
          set({ phase: code === 'token-rejected' ? 'setup' : 'failed', problem: message });
          return;
        }

        player.attach(music, await options.loadMusicKit());
        for (const name of ACCOUNT_EVENTS) music.addEventListener(name, syncAccount);
        options.onConnected?.(music);
        syncAccount();
        set({ phase: 'ready' });
      },

      async signIn() {
        if (!music) return;
        set({ isSigningIn: true });
        try {
          await music.authorize();
        } catch (error) {
          // This also is what MusicKit reports when its window is simply closed.
          if (toMusicError(error).code !== 'sign-in-expired') throw toMusicError(error);
        } finally {
          set({ isSigningIn: false });
          syncAccount();
        }
      },

      async signOut() {
        if (!music) return;
        await player.stop();
        await music.unauthorize();
        syncAccount();
      },
    };
  });
}

/** MusicKit accepts any well-formed token, so this asks Apple about it. */
async function checkToken(music: MusicKitInstance): Promise<void> {
  try {
    await music.api.music(`/v1/storefronts/${music.storefrontId}`);
  } catch (error) {
    const { code } = toMusicError(error);
    if (code === 'token-rejected' || code === 'sign-in-expired') throw musicError('token-rejected', error);
    if (code === 'offline') throw error;
    // Anything else is a passing problem on Apple's side.
  }
}
