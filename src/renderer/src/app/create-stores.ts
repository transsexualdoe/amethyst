import type { AmethystBridge, Bootstrap } from '@shared/bridge';
import type { Track } from '@shared/track';
import { type AudioPart, FileMusic, fileMusicKit } from '@/files/file-music';
import { showFilesOnMediaControls } from '@/files/media-session';
import { createHapticsStore } from '@/haptics/store';
import { createPluginsStore } from '@/plugins/store';
import { openCache } from '@/lib/cache';
import { forgetAllPages } from '@/lib/page-cache';
import { rememberPage, startPage } from '@/lib/start-page';
import { LyricsSharer } from '@/lyrics/share';
import { LyricsSource } from '@/lyrics/source';
import { AppleMusicApi } from '@/musickit/api';
import { Catalog } from '@/musickit/catalog';
import { type MusicError, musicError, withoutSubscription } from '@/musickit/errors';
import { addToApplePlaylist, createApplePlaylist, loadLibrary } from '@/musickit/library';
import { loadMusicKit } from '@/musickit/loader';
import { PlayerController } from '@/musickit/player';
import type { MusicKitInstance } from '@/musickit/types';
import { Deck } from '@/player/deck';
import { WebEngine } from '@/player/web-engine';
import { createFilesStore } from '@/stores/files';
import { createLibraryStore } from '@/stores/library';
import { createListeningStore } from '@/stores/listening';
import { createPlayerStore } from '@/stores/player';
import { createPlaylistsStore } from '@/stores/playlists';
import { createSessionStore } from '@/stores/session';
import { createSettingsStore } from '@/stores/settings';
import { createUiStore } from '@/stores/ui';
import { createViewPrefsStore } from '@/stores/view-prefs';

export type Stores = ReturnType<typeof createStores>;

const WEB_PLAYER_OFF =
  'This song is from Apple Music. In Settings, turn on Apple Music or add a developer token.';

interface StoresOptions {
  /** Plays the listener's files. */
  audio?: AudioPart;
  /** Asks whether the file behind an address is still there. */
  fileExists?: (address: string) => Promise<boolean>;
  /** Shows them outside the app, on the media controls of the system. */
  showOnMediaControls?: typeof showFilesOnMediaControls;
}

/** Creates every part of the app and connects them. Nothing else here is global. */
export function createStores(
  boot: Bootstrap,
  bridge: AmethystBridge,
  { audio = new Audio(), fileExists, showOnMediaControls = showFilesOnMediaControls }: StoresOptions = {},
) {
  const isPhone = boot.platform === 'android';
  const ui = createUiStore(
    startPage({
      hasToken: boot.developerToken !== null,
      hasWebPlayer: boot.settings.webPlayer.enabled,
      hasFiles: boot.files.folders.length > 0,
      isPhone,
    }),
  );
  ui.subscribe(({ route }, before) => {
    if (route !== before.route) rememberPage(route);
  });
  const viewPrefs = createViewPrefsStore();
  const appleMusic = new PlayerController();
  const fileController = new PlayerController();
  fileController.attach(new FileMusic(audio, { ...(fileExists && { exists: fileExists }) }), fileMusicKit);
  const web = new WebEngine({ send: (command) => void bridge.controlWebPlayer(command) });
  const deck = new Deck({ apple: appleMusic, files: fileController, web });
  showOnMediaControls({ files: fileController, player: deck });
  const hasWebPlayer = () => settings.getState().settings.webPlayer.enabled;
  bridge.onWebPlayerState((state) => {
    if (hasWebPlayer()) web.update(state);
  });

  let music: MusicKitInstance | null = null;
  const api = new AppleMusicApi({
    request: (...request) =>
      music ? music.api.music(...request) : Promise.reject(musicError('not-connected')),
  });
  const storefront = () => session.getState().storefront;

  /** Shows a problem as a message, with the button most likely to solve it. */
  const report = (error: MusicError, track: Track | null = null): void => {
    const isWebPlayerOff = error.code === 'not-connected' && !hasWebPlayer();
    const message = isWebPlayerOff ? WEB_PLAYER_OFF : error.message;
    const text = track ? `“${track.title}” could not be played. ${message}` : message;
    const signIn = { label: 'Sign In', run: () => void session.getState().signIn().catch(report) };
    const openSettings = { label: 'Settings', run: () => ui.getState().openDialog({ type: 'settings' }) };
    const openAdvanced = { label: 'Settings', run: () => ui.getState().openDialog({ type: 'settings', isAdvanced: true }) };
    const openWebPlayer = { label: 'Apple Music', run: () => ui.getState().navigate({ view: 'web' }) };
    const actions: Partial<Record<MusicError['code'], { label: string; run: () => void }>> = {
      'sign-in-required': signIn,
      'sign-in-expired': signIn,
      'token-rejected': openAdvanced,
      'not-connected': isWebPlayerOff ? openSettings : openWebPlayer,
      drm: openAdvanced,
    };
    const action = actions[error.code];
    ui.getState().toast({ text, tone: 'problem', ...(action && { action }) });
  };

  const library = createLibraryStore({
    cache: openCache('amethyst-library-1'),
    load: (options) => loadLibrary(api, options),
  });
  library.subscribe((state, before) => {
    if (state.error && state.error !== before.error) report(state.error);
  });

  const session = createSessionStore({
    player: appleMusic,
    loadMusicKit,
    appVersion: boot.appVersion,
    onConnected: (connected) => {
      music = connected;
    },
    onSignedIn: () => {
      forgetAllPages();
      void library.getState().open();
    },
    onSignedOut: () => {
      forgetAllPages();
      void library.getState().forget();
    },
  });

  const playlists = createPlaylistsStore({
    initial: boot.playlists,
    save: (list) => bridge.savePlaylists(list),
    apple: {
      create: async (name, tracks) => {
        const playlist = await createApplePlaylist(api, name, tracks);
        library.getState().addPlaylist(playlist);
        return playlist;
      },
      add: (id, tracks) => addToApplePlaylist(api, id, tracks),
    },
    onSaveFailed: () =>
      ui.getState().toast({ text: `Your playlists could not be saved to this ${isPhone ? 'phone' : 'PC'}.`, tone: 'problem' }),
  });

  const files = createFilesStore({
    initial: boot.files,
    bridge,
    onTracks: (tracks) => {
      library.getState().showFiles(tracks);
      playlists.getState().updateFiles(tracks);
      fileController.updateTracks(tracks);
    },
  });

  const settings = createSettingsStore({
    boot,
    bridge,
    onTokenChanged: async (developerToken) => {
      // MusicKit keeps its first token, so a second one needs a fresh page.
      if (music) window.location.reload();
      else await session.getState().connect(developerToken);
    },
  });

  settings.subscribe(({ settings: { webPlayer } }, before) => {
    if (webPlayer.enabled || !before.settings.webPlayer.enabled) return;
    // Its page closes now, and the music in it ends.
    web.update(null);
    deck.leaveWeb();
  });

  const listening = createListeningStore({ initial: boot.listening, playCounts: boot.playCounts });

  const player = createPlayerStore({
    player: deck,
    playCounts: boot.playCounts,
    publish: (snapshot) => bridge.publishPlayback(snapshot),
    countPlay: (key) => {
      listening.getState().addPlay(key);
      return bridge.countPlay(key);
    },
    countSkip: (key) => {
      listening.getState().addSkip(key);
      // Nothing is lost that is worth a message.
      bridge.countSkip(key).catch(() => undefined);
    },
    report: (error, track) => {
      const { isSignedIn, hasSubscription } = session.getState();
      report(isSignedIn && hasSubscription === false ? withoutSubscription(error) : error, track);
    },
  });

  bridge.onHeardOnPhone(({ key, event, total }) => {
    if (event === 'skipped') return listening.getState().addSkip(key);
    listening.getState().addPlay(key);
    player.setState(({ playCounts }) => ({ playCounts: { ...playCounts, [key]: total } }));
  });

  const lyrics = new LyricsSource({ api, storefront });
  const sharer = new LyricsSharer({
    find: (track, useLrclib, signal) => lyrics.find(track, useLrclib, signal),
    publish: (current) => bridge.publishLyrics(current),
  });
  const shareLyrics = () =>
    sharer.update(player.getState().current?.track, settings.getState().settings.lyrics.useLrclib);
  player.subscribe(shareLyrics);
  settings.subscribe(shareLyrics);

  const haptics = createHapticsStore({ boot, bridge, player, settings, toast: ui.getState().toast });

  const plugins = createPluginsStore({
    initial: boot.plugins,
    appVersion: boot.appVersion,
    bridge,
    player,
    library,
    playlists,
    toast: ui.getState().toast,
    navigate: ui.getState().navigate,
  });

  bridge.onHistoryCommand((direction) => ui.getState()[direction]());

  return {
    bridge,
    catalog: new Catalog({ api, storefront }),
    lyrics,
    report,
    ui,
    viewPrefs,
    library,
    listening,
    files,
    session,
    playlists,
    settings,
    player,
    haptics,
    plugins,
  };
}
