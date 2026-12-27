import type { HapticsMode, HapticsSettings, Tempo } from '@shared/haptics';
import { patternLevel } from './patterns';
import type { SoundCapture } from './sound-capture';
import { isSilent, SoundFollower } from './sound-follower';
import { beatsAt } from './tempo';

export interface NowPlaying {
  /** Changes with every song that starts. */
  key: string | null;
  /** The song whose saved tempo applies. */
  tempoKey: string | null;
  /** Whether music can be heard: playing, not muted and not turned down to nothing. */
  isSounding: boolean;
  /** The exact place in the song. */
  seconds: number;
}

export interface ConductorState {
  /** What drives the devices right now, or `null` while they rest. */
  active: HapticsMode | null;
  /** Why the chosen mode is not doing its job. */
  notice: 'no-tempo' | 'capture-failed' | 'silent' | null;
  sound: 'closed' | 'listening' | 'hearing';
}

interface ConductorOptions {
  playing: () => NowPlaying;
  settings: () => HapticsSettings;
  tempo: (key: string) => Tempo | undefined;
  /** Whether the user, or a lost connection, stopped the devices. */
  isStopped: () => boolean;
  openCapture: (onLost: () => void) => Promise<SoundCapture>;
  drive: (level: number | null) => void;
  onChange: (state: ConductorState) => void;
}

/** The devices reach full strength this long after they start. */
const RAMP_MS = 2_000;
/** A song that plays this long without a sound cannot be captured. */
const SILENCE_MS = 3_000;
/** Shorter noises come from other programs. */
const HEARD_MS = 500;
/** The capture stays open for this long without music, to bridge the gap between songs. */
const PATIENCE_MS = 3_000;
const LONGEST_STEP_MS = 250;

/** Decides, many times a second, how strongly the devices run, and what decides that. */
export class Conductor {
  readonly #options: ConductorOptions;
  #state: ConductorState = { active: null, notice: null, sound: 'closed' };
  #lastUpdate: number | undefined;
  #key: string | null = null;
  #isDriving = false;
  #gain = 0;
  #patternBeats = 0;

  #capture: SoundCapture | undefined;
  #isOpening = false;
  /** Goes up when the capture closes, so that one that opens too late is dropped. */
  #captureTurn = 0;
  #hasFailed = false;
  #follower = new SoundFollower();
  #restingMs = 0;
  /** How long the song has been without a sound, or with sound, until now. */
  #silentMs = 0;
  #audibleMs = 0;
  #isHeard = false;
  /** Stays on for the next songs too, until one of them is heard. */
  #isUnheard = false;

  constructor(options: ConductorOptions) {
    this.#options = options;
  }

  get state(): ConductorState {
    return this.#state;
  }

  update(now: number): void {
    const step = Math.min(Math.max(now - (this.#lastUpdate ?? now), 0), LONGEST_STEP_MS);
    this.#lastUpdate = now;
    const settings = this.#options.settings();
    const playing = this.#options.playing();
    if (playing.key !== this.#key) this.#startSong(playing.key);

    if (!settings.enabled || settings.mode !== 'sound' || this.#options.isStopped()) this.#forgetSound();
    if (!settings.enabled || !playing.isSounding || this.#options.isStopped()) {
      this.#restingMs += step;
      if (this.#restingMs > PATIENCE_MS) this.#closeCapture();
      this.#rest(null, null);
      return;
    }

    this.#restingMs = 0;
    const tempo = playing.tempoKey === null ? undefined : this.#options.tempo(playing.tempoKey);
    let mode = settings.mode;
    let notice: ConductorState['notice'] = null;
    let soundLevel = 0;
    if (mode === 'sound') {
      soundLevel = this.#listen(step, settings);
      if (this.#hasFailed) notice = 'capture-failed';
      else if (this.#isUnheard) notice = 'silent';
      if (notice) mode = tempo ? 'tap' : 'pattern';
    } else if (mode === 'tap' && !tempo) {
      this.#rest('tap', 'no-tempo');
      return;
    }

    this.#isDriving = true;
    this.#gain = Math.min(this.#gain + step / RAMP_MS, 1);
    this.#patternBeats += (step * settings.patternSpeed) / 60_000;
    const beats = mode === 'tap' && tempo ? beatsAt(tempo, playing.seconds * 1_000) : this.#patternBeats;
    const level = mode === 'sound' ? soundLevel : patternLevel(settings.pattern, beats) * settings.patternIntensity;
    this.#options.drive(level * this.#gain);
    this.#show(mode, notice);
  }

  #rest(active: HapticsMode | null, notice: ConductorState['notice']): void {
    this.#gain = 0;
    if (this.#isDriving) this.#options.drive(null);
    this.#isDriving = false;
    this.#show(active, notice);
  }

  #show(active: HapticsMode | null, notice: ConductorState['notice']): void {
    const sound = !this.#capture ? 'closed' : this.#isHeard ? 'hearing' : 'listening';
    const before = this.#state;
    if (active === before.active && notice === before.notice && sound === before.sound) return;
    this.#state = { active, notice, sound };
    this.#options.onChange(this.#state);
  }

  #startSong(key: string | null): void {
    this.#key = key;
    this.#hasFailed = false;
    this.#isHeard = false;
    this.#silentMs = 0;
    this.#audibleMs = 0;
  }

  #listen(step: number, settings: HapticsSettings): number {
    if (!this.#capture) {
      if (!this.#isOpening && !this.#hasFailed) void this.#openCapture();
      return 0;
    }
    const sample = this.#capture.read();
    if (isSilent(sample)) {
      this.#audibleMs = 0;
      this.#silentMs += step;
      if (!this.#isHeard && this.#silentMs > SILENCE_MS) this.#isUnheard = true;
    } else {
      this.#audibleMs += step;
      if (this.#audibleMs >= HEARD_MS) {
        this.#isHeard = true;
        this.#isUnheard = false;
      }
    }
    return this.#follower.next(sample, step / 1_000, settings);
  }

  async #openCapture(): Promise<void> {
    this.#isOpening = true;
    const turn = this.#captureTurn;
    const fail = () => {
      if (turn !== this.#captureTurn) return;
      this.#closeCapture();
      this.#hasFailed = true;
    };
    try {
      const capture = await this.#options.openCapture(fail);
      if (turn === this.#captureTurn) {
        this.#capture = capture;
        this.#isOpening = false;
      } else capture.close();
    } catch (error) {
      console.warn('The sound of this computer cannot be captured:', error);
      fail();
    }
  }

  #closeCapture(): void {
    this.#captureTurn += 1;
    this.#isOpening = false;
    this.#capture?.close();
    this.#capture = undefined;
    this.#follower = new SoundFollower();
  }

  /** Stops listening, and gives the sound a new chance the next time. */
  #forgetSound(): void {
    this.#closeCapture();
    this.#hasFailed = false;
    this.#isUnheard = false;
    this.#silentMs = 0;
  }
}
