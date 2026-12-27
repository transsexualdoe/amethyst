import { describe, expect, test } from 'vitest';
import { clickRow, emptySelection, moveSelection, reconcileSelection, selectAllRows } from '@/lib/selection';

const keys = ['a', 'b', 'c', 'd', 'e'];
const plain = { extend: false, toggle: false };
const selected = (selection: { keys: ReadonlySet<string> }) => [...selection.keys].sort().join('');

describe('clicking rows', () => {
  test('selects one row', () => {
    const first = clickRow(emptySelection, keys, 'b', plain);
    expect(selected(clickRow(first, keys, 'd', plain))).toBe('d');
  });

  test('shift extends from the first click, in both directions', () => {
    const start = clickRow(emptySelection, keys, 'c', plain);
    const down = clickRow(start, keys, 'e', { extend: true, toggle: false });
    expect(selected(down)).toBe('cde');
    expect(selected(clickRow(down, keys, 'a', { extend: true, toggle: false }))).toBe('abc');
  });

  test('ctrl adds and removes single rows', () => {
    const start = clickRow(emptySelection, keys, 'a', plain);
    const two = clickRow(start, keys, 'd', { extend: false, toggle: true });
    expect(selected(two)).toBe('ad');
    expect(selected(clickRow(two, keys, 'a', { extend: false, toggle: true }))).toBe('d');
  });
});

describe('the keyboard', () => {
  test('moves one row and stops at the ends', () => {
    const start = clickRow(emptySelection, keys, 'b', plain);
    const up = moveSelection(start, keys, -1, false);
    expect(selected(up)).toBe('a');
    expect(selected(moveSelection(up, keys, -1, false))).toBe('a');
  });

  test('starts at the top when nothing is selected', () => {
    expect(selected(moveSelection(emptySelection, keys, 1, false))).toBe('a');
  });

  test('extends with shift, and shrinks when turning back', () => {
    const start = clickRow(emptySelection, keys, 'b', plain);
    const down = moveSelection(moveSelection(start, keys, 1, true), keys, 1, true);
    expect(selected(down)).toBe('bcd');
    expect(selected(moveSelection(down, keys, -1, true))).toBe('bc');
  });
});

test('selects everything', () => {
  expect(selected(selectAllRows(keys))).toBe('abcde');
});

test('forgets rows that are gone, for example after filtering', () => {
  const all = selectAllRows(keys);
  const left = reconcileSelection(all, ['b', 'd']);
  expect(selected(left)).toBe('bd');
  expect(selected(moveSelection(left, ['b', 'd'], 1, false))).toMatch(/^[bd]$/);
});

test('returns the same object when nothing changed, so tables do not redraw', () => {
  const one = clickRow(emptySelection, keys, 'b', plain);
  expect(reconcileSelection(one, keys)).toBe(one);
});
