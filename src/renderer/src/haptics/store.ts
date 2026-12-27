import type { AmethystBridge, Bootstrap } from '@shared/bridge';
import type { HapticsReport, Tempo } from '@shared/haptics';
import { playCountKey } from '@shared/track';
import { create, type StoreApi } from 'zustand';
import type { PlayerState } from '@/stores/player';
import type { SettingsState } from '@/stores/settings';
import type { ToastOptions } from '@/stores/ui';
import { Conductor, type ConductorState } from './conductor';
import { openSoundCapture } from './sound-capture';
import { TapTempo } from './tempo';

export interface HapticsState {
  report: HapticsReport;
  conductor: ConductorState;
  /** How strongly the devices run right now, before the limit. */
  level: number;
  /** Tempos the user tapped, by `tempoKey`. */
  tempos: Record<string, Tempo>;
  /** Taps of the count that is going on. */
  taps: number;

  stop(): void;
  resume(): void;
  reconnect(): void;
  scan(): Promise<void>;
  /** Call this at the moment of a beat. */
  tap(): void;
  clearTempo(): void;
}

interface HapticsOptions {
  boot: Pick<Bootstrap, 'haptics' | 'tempos'>;
  bridge: AmethystBridge;
  player: StoreApi<PlayerState>;
  settings: StoreApi<SettingsState>;
  toast: (toast: ToastOptions) => void;
}

const TICK_MS = 50;

/** A preview starts somewhere inside the song, so its beat lies elsewhere than in the full song. */
export function tempoKey({ current, isPreview }: Pick<PlayerState, 'current' | 'isPreview'>): string | null {
  if (!current) return null;
  const key = playCountKey(current.track);
  return isPreview ? `preview:${key}` : key;
}

export function describeNotice({ active, notice }: ConductorState): string | null {
  const instead = active === 'tap' ? 'its tapped tempo' : 'a pattern';
  switch (notice) {
    case 'silent':
      return `Amethyst cannot hear this song, so the devices follow ${instead}. The song may be protected, or Windows may be muted.`;
    case 'capture-failed':
      return `The sound of this PC could not be captured, so the devices follow ${instead}.`;
    case 'no-tempo':
      return 'This song has no tempo yet. Play it and tap the beat below.';
    case null:
      return null;
  }
}

export function createHapticsStore({ boot, bridge, player, settings, toast }: HapticsOptions) {
  const tapper = new TapTempo();
  const options = () => settings.getState().settings.haptics;

  const saveTempo = (key: string, tempo: Tempo | null) => {
    const { [key]: _old, ...others } = store.getState().tempos;
    store.setState({ tempos: tempo ? { ...others, [key]: tempo } : others });
    bridge
      .saveTempo(key, tempo)
      .catch(() => toast({ text: 'The tempo could not be saved to this PC.', tone: 'problem' }));
  };

  const store = create<HapticsState>()((set) => ({
    report: boot.haptics,
    conductor: { active: null, notice: null, sound: 'closed' },
    level: 0,
    tempos: boot.tempos,
    taps: 0,

    stop: () => bridge.stopHaptics(),
    resume: () => void bridge.resumeHaptics(),
    reconnect: () => void bridge.reconnectHaptics(),
    scan: () => bridge.scanForDevices(),
    tap() {
      const state = player.getState();
      const key = tempoKey(state);
      if (key === null || state.status !== 'playing') return;
      const tempo = tapper.tap(state.currentTime() * 1_000);
      set({ taps: tapper.count });
      if (tempo) saveTempo(key, tempo);
    },
    clearTempo() {
      const key = tempoKey(player.getState());
      tapper.reset();
      set({ taps: 0 });
      if (key !== null) saveTempo(key, null);
    },
  }));

  let lastNotice: ConductorState['notice'] = null;
  const conductor = new Conductor({
    playing() {
      const state = player.getState();
      return {
        key: state.current?.key ?? null,
        tempoKey: tempoKey(state),
        isSounding: state.status === 'playing' && !state.muted && state.volume > 0,
        seconds: state.currentTime(),
      };
    },
    settings: options,
    tempo: (key) => store.getState().tempos[key],
    isStopped: () => {
      const { connection, stopped } = store.getState().report;
      return connection !== 'connected' || stopped !== null;
    },
    openCapture: openSoundCapture,
    drive(level) {
      bridge.driveHaptics(level);
      store.setState({ level: level ?? 0 });
    },
    onChange(state) {
      store.setState({ conductor: state });
      const { active, notice } = state;
      // Pausing hides a notice for a while; that is no reason to say it again.
      if (active === null) return;
      if (notice && notice !== 'no-tempo' && notice !== lastNotice) {
        toast({ text: describeNotice(state)!, tone: 'problem' });
      }
      lastNotice = notice;
    },
  });

  const update = () => conductor.update(performance.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  const follow = () => {
    const { enabled } = options();
    if (enabled) timer ??= setInterval(update, TICK_MS);
    else {
      clearInterval(timer);
      timer = undefined;
    }
    update();
  };

  let tapped = tempoKey(player.getState());
  player.subscribe((state) => {
    if (tempoKey(state) !== tapped) {
      tapped = tempoKey(state);
      tapper.reset();
      store.setState({ taps: 0 });
    }
    // Pausing and muting act at once, not with the next tick.
    if (options().enabled) update();
  });
  settings.subscribe((state, before) => {
    if (state.settings.haptics !== before.settings.haptics) follow();
  });
  bridge.onHapticsStatus((report) => {
    const before = store.getState().report;
    store.setState({ report });
    if (report.stopped === 'connection-lost' && before.stopped !== 'connection-lost') {
      toast({
        text: 'The connection to Intiface was lost, so the devices stopped.',
        tone: 'problem',
        action: { label: 'Resume', run: () => store.getState().resume() },
      });
    }
    update();
  });
  follow();

  return store;
}
