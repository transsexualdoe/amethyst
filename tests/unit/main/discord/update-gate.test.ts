import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { UpdateGate } from '../../../../src/main/discord/update-gate';

describe('UpdateGate', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function open() {
    const sent: number[] = [];
    return { sent, gate: new UpdateGate<number>({ limit: 5, windowMs: 20_000, send: (value) => sent.push(value) }) };
  }

  test('passes updates straight through under the limit', () => {
    const { sent, gate } = open();
    [1, 2, 3, 4, 5].forEach((value) => gate.push(value));
    expect(sent).toEqual([1, 2, 3, 4, 5]);
  });

  test('over the limit, waits and then sends only the newest', () => {
    const { sent, gate } = open();
    for (let value = 1; value <= 12; value += 1) gate.push(value);
    expect(sent).toEqual([1, 2, 3, 4, 5]);

    vi.advanceTimersByTime(19_999);
    expect(sent).toHaveLength(5);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([1, 2, 3, 4, 5, 12]);
  });

  test('never sends more than the limit in any window, however busy it gets', () => {
    const times: number[] = [];
    const gate = new UpdateGate<number>({ limit: 5, windowMs: 20_000, send: () => times.push(Date.now()) });
    for (let i = 0; i < 400; i += 1) {
      gate.push(i);
      vi.advanceTimersByTime(250);
    }
    for (const start of times) {
      expect(times.filter((time) => time >= start && time < start + 20_000).length).toBeLessThanOrEqual(5);
    }
    expect(times.length).toBeGreaterThan(20);
  });

  test('forgets a waiting update when cleared', () => {
    const { sent, gate } = open();
    for (let value = 1; value <= 8; value += 1) gate.push(value);
    gate.clear();
    vi.advanceTimersByTime(60_000);
    expect(sent).toEqual([1, 2, 3, 4, 5]);
  });
});
