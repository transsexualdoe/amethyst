import { expect, test } from 'vitest';
import { hotkeyProblem, matchesHotkey } from '@/plugins/hotkeys';

const press = (key: string, options: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keydown', { key, ...options });

test('recognises hotkeys, whatever the order and the keyboard', () => {
  expect(matchesHotkey('Ctrl+Shift+L', press('L', { ctrlKey: true, shiftKey: true }))).toBe(true);
  expect(matchesHotkey('shift + ctrl + l', press('l', { ctrlKey: true, shiftKey: true }))).toBe(true);
  expect(matchesHotkey('Ctrl+L', press('L', { ctrlKey: true, shiftKey: true }))).toBe(false);
  expect(matchesHotkey('Ctrl+L', press('l', { ctrlKey: true, altKey: true }))).toBe(false);
  // The number row of a Czech keyboard writes letters.
  expect(matchesHotkey('Ctrl+2', press('ě', { ctrlKey: true, code: 'Digit2' }))).toBe(true);
  expect(matchesHotkey('F9', press('F9'))).toBe(true);
});

test('refuses hotkeys that would get in the way of typing', () => {
  expect(hotkeyProblem('L')).toMatch(/Ctrl or Alt/);
  expect(hotkeyProblem('Shift+L')).toMatch(/Ctrl or Alt/);
  expect(hotkeyProblem('Ctrl+')).toMatch(/key/);
  expect(hotkeyProblem('Ctrl+Shift+L')).toBeNull();
  expect(hotkeyProblem('F9')).toBeNull();
});
