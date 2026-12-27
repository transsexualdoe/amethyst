import type { HapticsSettings } from '@shared/haptics';

/** How loud the sound is right now, in decibels; real silence is `-Infinity`. */
export interface SoundSample {
  loudness: number;
  bass: number;
}

export type FollowOptions = Pick<HapticsSettings, 'follow' | 'sensitivity' | 'smoothing' | 'autoLevel'>;

/** The volume of Windows lowers what is captured, so even −110 dB can be music. Below this there is nothing. */
const SILENCE_DB = -130;
const LOWEST_DB = -200;
/** How fast automatic levels get used to quieter music, in decibels per second. */
const EASING = 2.5;
const MIN_BEAT_GAP_S = 0.2;

export function isSilent({ loudness }: SoundSample): boolean {
  return loudness < SILENCE_DB;
}

/** Turns the sound of each moment into a level from 0 to 1. */
export class SoundFollower {
  /** The loudest recent moment, which automatic levels count as full strength. */
  #peak = -Infinity;
  #level = 0;
  #usualBass: number | undefined;
  #sinceBeat = Infinity;
  #isInBeat = false;

  next(sample: SoundSample, seconds: number, options: FollowOptions): number {
    const level =
      options.follow === 'beat'
        ? this.#followBeat(sample, seconds, options)
        : this.#followStrength(sample, seconds, options);
    this.#level = level < 0.01 ? 0 : Math.min(level, 1);
    return this.#level;
  }

  #followStrength(sample: SoundSample, seconds: number, options: FollowOptions): number {
    const { follow, sensitivity, smoothing, autoLevel } = options;
    const value = follow === 'bass' ? sample.bass : sample.loudness;
    if (!isSilent(sample)) this.#peak = Math.max(value, this.#peak - EASING * seconds);
    const top = autoLevel ? this.#peak : -10 - 40 * sensitivity;
    const range = 12 + 20 * sensitivity;
    const target = isSilent(sample) ? 0 : Math.min(Math.max((value - top) / range + 1, 0), 1);
    // Rising faster than falling keeps the kick of a beat even when it is smoothed.
    const time = smoothing * (target > this.#level ? 0.2 : 0.6);
    return time === 0 ? target : this.#level + (target - this.#level) * (1 - Math.exp(-seconds / time));
  }

  /** A beat is a moment when the bass is clearly stronger than it usually is. */
  #followBeat(sample: SoundSample, seconds: number, { sensitivity, smoothing }: FollowOptions): number {
    this.#sinceBeat += seconds;
    const faded = this.#level * Math.exp(-seconds / (0.12 + 0.4 * smoothing));
    if (isSilent(sample)) return faded;

    const bass = Math.max(sample.bass, LOWEST_DB);
    const usual = this.#usualBass ?? bass;
    this.#usualBass = usual + (bass - usual) * (1 - Math.exp(-seconds));
    const isStrong = bass - usual > 9 - 6 * sensitivity;
    const isBeat = isStrong && !this.#isInBeat && this.#sinceBeat >= MIN_BEAT_GAP_S;
    this.#isInBeat = isStrong;
    if (!isBeat) return faded;
    this.#sinceBeat = 0;
    return 1;
  }
}
