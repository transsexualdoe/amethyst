import { expect, test } from 'vitest';
import { hapticLevelSchema, settingsPatchSchema, tempoEntrySchema } from '../../../../src/main/schemas';

const isValid = (haptics: object) => settingsPatchSchema.safeParse({ haptics }).success;

test('refuses haptics settings that make no sense', () => {
  expect(isValid({ maxIntensity: 0.4, mode: 'tap' })).toBe(true);
  for (const bad of [{ maxIntensity: 1.1 }, { maxIntensity: -1 }, { mode: 'other' }, { patternSpeed: 9_999 }, { sensitivity: Number.NaN }]) {
    expect(isValid(bad), JSON.stringify(bad)).toBe(false);
  }
});

test('refuses levels and tempos that make no sense', () => {
  for (const good of [0, 0.5, 1, null]) expect(hapticLevelSchema.safeParse(good).success).toBe(true);
  for (const bad of [-0.1, 1.1, Number.NaN, '1', undefined]) expect(hapticLevelSchema.safeParse(bad).success).toBe(false);
  expect(tempoEntrySchema.safeParse({ key: '1', tempo: { bpm: 120, offsetMs: 3 } }).success).toBe(true);
  expect(tempoEntrySchema.safeParse({ key: '1', tempo: null }).success).toBe(true);
  expect(tempoEntrySchema.safeParse({ key: '1', tempo: { bpm: 0, offsetMs: 3 } }).success).toBe(false);
});
