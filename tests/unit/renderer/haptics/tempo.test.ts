import { describe, expect, test } from 'vitest';
import { patternLevel, PATTERNS } from '@/haptics/patterns';
import { beatsAt, TapTempo } from '@/haptics/tempo';

/** Taps along with a beat, a little early or late each time as people do. */
function tapAlong(tapper: TapTempo, { from = 10_000, period = 500, count = 8, jitter = 0, skip = [] as number[] }) {
  let tempo = null;
  for (let beat = 0; beat < count; beat += 1) {
    if (skip.includes(beat)) continue;
    tempo = tapper.tap(from + beat * period + (beat % 2 ? jitter : -jitter));
  }
  return tempo;
}

describe('TapTempo', () => {
  test('needs four taps, then finds the tempo and the place of the beat', () => {
    const tapper = new TapTempo();
    expect(tapAlong(tapper, { count: 3, from: 10_120 })).toBeNull();
    const tempo = tapper.tap(10_120 + 3 * 500)!;
    expect(tempo.bpm).toBeCloseTo(120, 3);
    expect(tempo.offsetMs).toBeCloseTo(120, 3);
  });

  test('evens out taps that are a little off', () => {
    const tempo = tapAlong(new TapTempo(), { count: 16, jitter: 25 })!;
    expect(tempo.bpm).toBeGreaterThan(118.5);
    expect(tempo.bpm).toBeLessThan(121.5);
  });

  test('forgives a missed beat and a double tap', () => {
    const tapper = new TapTempo();
    tapAlong(tapper, { count: 8, skip: [4] });
    tapper.tap(14_000);
    expect(tapper.tap(14_060)!.bpm).toBeCloseTo(120, 1);
  });

  test('starts over after a pause or a jump in the song', () => {
    const tapper = new TapTempo();
    tapAlong(tapper, { period: 500 });
    expect(tapper.tap(30_000)).toBeNull();
    expect(tapper.count).toBe(1);
    tapAlong(tapper, { from: 40_000, period: 600 });
    expect(tapper.tap(1_000)).toBeNull();
    expect(tapAlong(tapper, { from: 5_000, period: 600, count: 6 })!.bpm).toBeCloseTo(100, 3);
  });
});

test('the beat depends only on the place in the song, so pausing and seeking keep it aligned', () => {
  const tempo = { bpm: 120, offsetMs: 120 };
  expect(beatsAt(tempo, 120)).toBeCloseTo(0);
  expect(beatsAt(tempo, 60_120)).toBeCloseTo(120);
  expect(beatsAt(tempo, 0)).toBeCloseTo(-0.24);
});

describe('patternLevel', () => {
  test('stays between nothing and everything, before the first beat too', () => {
    for (const { name } of PATTERNS) {
      for (let beats = -5; beats < 9; beats += 0.037) {
        const level = patternLevel(name, beats);
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });

  test('has the shape its name says', () => {
    expect([0, 0.2, 0.7].map((beat) => patternLevel('pulse', beat))).toEqual([1, 1, 0]);
    expect(patternLevel('pulse', 7.1)).toBe(1);
    expect(patternLevel('wave', 0)).toBeCloseTo(0);
    expect(patternLevel('wave', 1)).toBeCloseTo(1);
    expect(patternLevel('ramp', 1)).toBeCloseTo(0.25);
    expect(patternLevel('ramp', 3.9)).toBeGreaterThan(0.9);
    expect(patternLevel('steady', 0.4)).toBe(1);
    expect(patternLevel('heartbeat', 0.05)).toBeGreaterThan(patternLevel('heartbeat', 1.2));
  });
});
