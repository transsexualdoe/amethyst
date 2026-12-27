import type { Tempo } from '@shared/haptics';

const MIN_TAPS = 4;
const MAX_TAPS = 64;
/** Closer taps are one finger bouncing; farther ones start a new count. Both match the tempos that can be saved. */
const MIN_GAP_MS = 150;
const MAX_GAP_MS = 3_000;

/** Finds the tempo of a song from taps, given as places in the song. */
export class TapTempo {
  #taps: number[] = [];
  #tempo: Tempo | null = null;

  get count(): number {
    return this.#taps.length;
  }

  /** Adds a tap and returns the tempo, once there are enough taps to tell. */
  tap(positionMs: number): Tempo | null {
    const gap = positionMs - (this.#taps.at(-1) ?? -Infinity);
    if (gap >= 0 && gap < MIN_GAP_MS) return this.#tempo;
    if (gap < 0 || gap > MAX_GAP_MS) this.reset();
    this.#taps = [...this.#taps, positionMs].slice(-MAX_TAPS);
    this.#tempo = this.#taps.length < MIN_TAPS ? null : fitTempo(this.#taps);
    return this.#tempo;
  }

  reset(): void {
    this.#taps = [];
    this.#tempo = null;
  }
}

/** Draws the straight line that lies closest to all taps, which evens out the ones that were off. */
function fitTempo(taps: number[]): Tempo {
  const gaps = taps.slice(1).map((tap, index) => tap - taps[index]!);
  const usualGap = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  const beats = [0];
  for (const gap of gaps) beats.push(beats.at(-1)! + Math.max(1, Math.round(gap / usualGap)));

  const middleBeat = average(beats);
  const middleTap = average(taps);
  const slope = beats.map((beat, index) => (beat - middleBeat) * (taps[index]! - middleTap));
  const spread = beats.map((beat) => (beat - middleBeat) ** 2);
  const period = average(slope) / average(spread);
  const firstBeat = middleTap - middleBeat * period;
  return { bpm: 60_000 / period, offsetMs: ((firstBeat % period) + period) % period };
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** How many beats into the song a place is. It depends on nothing else, so pausing and seeking cannot shift the beat. */
export function beatsAt({ bpm, offsetMs }: Tempo, positionMs: number): number {
  return ((positionMs - offsetMs) * bpm) / 60_000;
}
