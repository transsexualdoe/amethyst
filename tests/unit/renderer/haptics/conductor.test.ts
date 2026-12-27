import { DEFAULT_HAPTICS, type HapticsSettings, type Tempo } from '@shared/haptics';
import { beforeEach, describe, expect, test } from 'vitest';
import { Conductor, type ConductorState, type NowPlaying } from '@/haptics/conductor';
import type { SoundCapture } from '@/haptics/sound-capture';
import type { SoundSample } from '@/haptics/sound-follower';

const STEP = 50;
const SILENCE: SoundSample = { loudness: -Infinity, bass: -Infinity };
const LOUD: SoundSample = { loudness: -20, bass: -20 };

let now = 0;
let playing: NowPlaying;
let settings: HapticsSettings;
let tempos: Record<string, Tempo>;
let isStopped: boolean;
let sound: SoundSample;
let failsToCapture: boolean;
let captures: { isOpen: boolean; lose: () => void }[];
let driven: (number | null)[];
let state: ConductorState;
let conductor: Conductor;

beforeEach(() => {
  now = 1_000;
  playing = { key: 'a', tempoKey: 'a', isSounding: true, seconds: 0 };
  settings = { ...DEFAULT_HAPTICS, enabled: true };
  tempos = {};
  isStopped = false;
  sound = LOUD;
  failsToCapture = false;
  captures = [];
  driven = [];
  conductor = new Conductor({
    playing: () => playing,
    settings: () => settings,
    tempo: (key) => tempos[key],
    isStopped: () => isStopped,
    openCapture: async (onLost) => {
      if (failsToCapture) throw new Error('No capture');
      const entry = { isOpen: true, lose: onLost };
      captures.push(entry);
      return { read: () => sound, close: () => void (entry.isOpen = false) } satisfies SoundCapture;
    },
    drive: (level) => driven.push(level),
    onChange: (next) => (state = next),
  });
  state = conductor.state;
});

/** Lets time pass, for the music too while it plays. */
async function run(ms: number): Promise<number[]> {
  const from = driven.length;
  for (let passed = 0; passed < ms; passed += STEP) {
    now += STEP;
    if (playing.isSounding) playing = { ...playing, seconds: playing.seconds + STEP / 1_000 };
    conductor.update(now);
    await Promise.resolve();
    await Promise.resolve();
  }
  return driven.slice(from).filter((level) => level !== null);
}

const isCapturing = () => captures.some((capture) => capture.isOpen);
const update = () => conductor.update(now);

test('does nothing at all while it is off', async () => {
  settings = { ...settings, enabled: false };
  await run(1_000);
  expect(driven).toEqual([]);
  expect(captures).toEqual([]);
  expect(state.active).toBeNull();
});

describe('resting', () => {
  test.each(['sound', 'tap', 'pattern'] as const)('rests at once in %s mode when the music stops sounding', async (mode) => {
    settings = { ...settings, mode, pattern: 'steady' };
    tempos['a'] = { bpm: 120, offsetMs: 0 };
    expect((await run(3_000)).at(-1)).toBeGreaterThan(0);
    // Paused, muted, turned down to nothing or between two songs.
    playing = { ...playing, isSounding: false };
    update();
    expect(driven.at(-1)).toBeNull();
    const count = driven.length;
    await run(500);
    expect(driven).toHaveLength(count);
  });

  test('rests while stopped, and starts gently after resuming', async () => {
    settings = { ...settings, mode: 'pattern', pattern: 'steady', patternIntensity: 1 };
    await run(3_000);
    expect(driven.at(-1)).toBe(1);
    isStopped = true;
    update();
    expect(driven.at(-1)).toBeNull();
    isStopped = false;
    const levels = await run(3_000);
    expect(levels[0]).toBeLessThan(0.1);
    expect(levels.at(-1)).toBe(1);
  });

  test('listens only while music plays, with a little patience between songs', async () => {
    await run(500);
    expect(isCapturing()).toBe(true);
    playing = { ...playing, isSounding: false };
    await run(1_000);
    expect(isCapturing()).toBe(true);
    await run(3_000);
    expect(isCapturing()).toBe(false);
    expect(state.sound).toBe('closed');
  });

  test('stops listening at once when switched off, stopped or in another mode', async () => {
    for (const change of [{ enabled: false }, { mode: 'pattern' as const }]) {
      settings = { ...settings, enabled: true, mode: 'sound' };
      await run(300);
      expect(isCapturing()).toBe(true);
      settings = { ...settings, ...change };
      update();
      expect(isCapturing()).toBe(false);
    }
    settings = { ...settings, enabled: true, mode: 'sound' };
    await run(300);
    isStopped = true;
    update();
    expect(isCapturing()).toBe(false);
  });

  test('drops a capture that opens after it was switched off', async () => {
    update();
    settings = { ...settings, enabled: false };
    update();
    await run(200);
    expect(captures).toHaveLength(1);
    expect(isCapturing()).toBe(false);
  });
});

describe('tap tempo', () => {
  beforeEach(() => {
    settings = { ...settings, mode: 'tap', pattern: 'pulse', patternIntensity: 0.6 };
  });

  test('asks for a tempo and stays still without one', async () => {
    expect(await run(1_000)).toEqual([]);
    expect(state).toMatchObject({ active: 'tap', notice: 'no-tempo' });
  });

  test('is in time with the song, after seeking too', async () => {
    tempos['a'] = { bpm: 120, offsetMs: 100 };
    await run(3_000);
    expect(state.notice).toBeNull();
    const at = (seconds: number) => {
      playing = { ...playing, seconds };
      now += STEP;
      update();
      return driven.at(-1);
    };
    expect(at(60.12)).toBeCloseTo(0.6);
    expect(at(60.42)).toBe(0);
    expect(at(8.12)).toBeCloseTo(0.6);
    expect(at(8.42)).toBe(0);
  });
});

test('patterns repeat at their own speed, also when the place in the song is unknown', async () => {
  settings = { ...settings, mode: 'pattern', pattern: 'pulse', patternSpeed: 120, patternIntensity: 1 };
  await run(3_000);
  playing = { ...playing, seconds: 0 };
  const levels: number[] = [];
  for (let step = 0; step < 40; step += 1) {
    now += STEP;
    update();
    levels.push(driven.at(-1)!);
  }
  const starts = levels.filter((level, index) => level > 0 && levels[index - 1] === 0);
  expect(starts.length).toBeGreaterThanOrEqual(3);
  expect(starts.length).toBeLessThanOrEqual(5);
});

describe('fallback', () => {
  test('follows the sound while there is some', async () => {
    const levels = await run(4_000);
    expect(state).toEqual({ active: 'sound', notice: null, sound: 'hearing' });
    expect(levels.at(-1)).toBeGreaterThan(0.9);
  });

  test('uses patterns when capturing fails, or the tempo if the song has one', async () => {
    failsToCapture = true;
    expect((await run(2_000)).length).toBeGreaterThan(0);
    expect(state).toMatchObject({ active: 'pattern', notice: 'capture-failed' });
    tempos['a'] = { bpm: 120, offsetMs: 0 };
    await run(100);
    expect(state).toMatchObject({ active: 'tap', notice: 'capture-failed' });
  });

  test('uses the fallback when a playing song is captured as silence', async () => {
    sound = SILENCE;
    await run(2_000);
    expect(state).toMatchObject({ active: 'sound', notice: null, sound: 'listening' });
    await run(2_000);
    expect(state).toMatchObject({ active: 'pattern', notice: 'silent' });
  });

  test('goes back to the sound when the next song can be heard', async () => {
    sound = SILENCE;
    await run(4_000);
    playing = { ...playing, key: 'b', tempoKey: 'b', seconds: 0 };
    sound = LOUD;
    await run(2_000);
    expect(state).toEqual({ active: 'sound', notice: null, sound: 'hearing' });
  });

  test('a short noise from another program does not count as hearing the song', async () => {
    sound = SILENCE;
    await run(4_000);
    sound = LOUD;
    await run(300);
    sound = SILENCE;
    await run(1_000);
    expect(state).toMatchObject({ active: 'pattern', notice: 'silent' });
  });

  test('a quiet passage in a song that was heard is just quiet', async () => {
    await run(3_000);
    sound = SILENCE;
    const levels = await run(20_000);
    expect(state).toMatchObject({ active: 'sound', notice: null });
    expect(levels.at(-1)).toBe(0);
  });

  test('uses the fallback when the capture ends, and tries again with the next song', async () => {
    await run(3_000);
    captures[0]!.lose();
    await run(200);
    expect(state).toMatchObject({ active: 'pattern', notice: 'capture-failed' });
    playing = { ...playing, key: 'b', seconds: 0 };
    await run(1_500);
    expect(captures).toHaveLength(2);
    expect(state).toMatchObject({ active: 'sound', notice: null });
  });
});
