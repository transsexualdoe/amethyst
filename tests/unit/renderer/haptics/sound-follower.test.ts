import { describe, expect, test } from 'vitest';
import { type FollowOptions, isSilent, SoundFollower, type SoundSample } from '@/haptics/sound-follower';

const STEP = 0.05;
const NORMAL: FollowOptions = { follow: 'bass', sensitivity: 0.5, smoothing: 0, autoLevel: true };
const SILENCE: SoundSample = { loudness: -Infinity, bass: -Infinity };

/** A kick drum twice a second over a quieter bass line; `volume` in decibels. */
const kicks = (step: number, volume = 0): SoundSample => {
  const bass = volume + (step % 10 < 2 ? -20 : -38);
  return { bass, loudness: volume - 18 };
};

function play(follower: SoundFollower, seconds: number, sound: (step: number) => SoundSample, options = NORMAL): number[] {
  return Array.from({ length: Math.round(seconds / STEP) }, (_, step) => follower.next(sound(step), STEP, options));
}

const average = (levels: number[]) => levels.reduce((sum, level) => sum + level, 0) / levels.length;

describe('SoundFollower', () => {
  test('follows the bass', () => {
    const levels = play(new SoundFollower(), 2, kicks).slice(-10);
    expect(Math.max(...levels)).toBeGreaterThan(0.9);
    expect(Math.min(...levels)).toBeLessThan(0.3);
  });

  test('levels itself, so the volume of Windows makes no difference', () => {
    const loud = play(new SoundFollower(), 3, kicks);
    const quiet = play(new SoundFollower(), 3, (step) => kicks(step, -75));
    quiet.forEach((level, index) => expect(level).toBeCloseTo(loud[index]!, 5));
  });

  test('gets used to a lower volume within some seconds', () => {
    const follower = new SoundFollower();
    play(follower, 3, kicks);
    expect(Math.max(...play(follower, 1, (step) => kicks(step, -30)))).toBeLessThan(0.3);
    expect(Math.max(...play(follower, 20, (step) => kicks(step, -30)).slice(-20))).toBeGreaterThan(0.8);
  });

  test('without automatic levels, quieter music is felt less', () => {
    const options = { ...NORMAL, autoLevel: false };
    const loud = average(play(new SoundFollower(), 3, kicks, options));
    const quiet = average(play(new SoundFollower(), 3, (step) => kicks(step, -12), options));
    expect(quiet).toBeLessThan(loud / 1.5);
  });

  test('reacts to more when it is more sensitive', () => {
    const low = average(play(new SoundFollower(), 3, kicks, { ...NORMAL, sensitivity: 0 }));
    const high = average(play(new SoundFollower(), 3, kicks, { ...NORMAL, sensitivity: 1 }));
    expect(high).toBeGreaterThan(low);
  });

  test('smoothing makes the changes gentler', () => {
    const biggestJump = (levels: number[]) => Math.max(...levels.slice(1).map((level, index) => Math.abs(level - levels[index]!)));
    const rough = play(new SoundFollower(), 3, kicks).slice(-40);
    const smooth = play(new SoundFollower(), 3, kicks, { ...NORMAL, smoothing: 1 }).slice(-40);
    expect(biggestJump(smooth)).toBeLessThan(biggestJump(rough) / 2);
  });

  test('turns beats into short pulses and ignores a steady sound', () => {
    const options: FollowOptions = { ...NORMAL, follow: 'beat' };
    const levels = play(new SoundFollower(), 4, kicks, options).slice(-40);
    const starts = levels.filter((level, index) => level > 0.9 && (levels[index - 1] ?? 1) < 0.5);
    expect(starts.length).toBeGreaterThanOrEqual(3);
    expect(starts.length).toBeLessThanOrEqual(5);
    const steady = play(new SoundFollower(), 4, () => ({ bass: -20, loudness: -20 }), options).slice(-40);
    expect(Math.max(...steady)).toBe(0);
  });

  test('comes to rest in silence and always stays between 0 and 1', () => {
    const follower = new SoundFollower();
    const options = { ...NORMAL, smoothing: 1 };
    const levels = [...play(follower, 2, kicks, options), ...play(follower, 6, () => SILENCE, options)];
    expect(levels.at(-1)).toBe(0);
    expect(levels.every((level) => level >= 0 && level <= 1)).toBe(true);
  });
});

test('tells very quiet music from real silence', () => {
  expect(isSilent(SILENCE)).toBe(true);
  expect(isSilent({ loudness: -112, bass: -115 })).toBe(false);
});
