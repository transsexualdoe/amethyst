import { expect, test } from 'vitest';
import { createListeningStore } from '@/stores/listening';

test('remembers everything at once, but only shows it when asked', () => {
  const store = createListeningStore({ initial: { a: { plays: [1], skips: 0 } }, playCounts: { a: 1 } });
  const before = store.getState().basis;
  store.getState().addPlay('a');
  store.getState().addSkip('b');
  expect(store.getState().basis).toBe(before);
  expect(before.history).toEqual({ a: { plays: [1], skips: 0 } });

  store.getState().refresh({ a: 2 });
  const { history, playCounts } = store.getState().basis;
  expect(history['a']!.plays).toEqual([1, expect.any(Number)]);
  expect(history['b']).toEqual({ plays: [], skips: 1 });
  expect(playCounts).toEqual({ a: 2 });
});

test('works for IDs that clash with built-in object names', () => {
  const store = createListeningStore({ initial: {}, playCounts: {} });
  store.getState().addSkip('constructor');
  store.getState().refresh({});
  expect(store.getState().basis.history['constructor']).toEqual({ plays: [], skips: 1 });
});
