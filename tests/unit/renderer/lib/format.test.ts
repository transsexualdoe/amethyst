import { describe, expect, test } from 'vitest';
import { formatClock, formatCount, formatDate, formatLength, formatYear } from '@/lib/format';

test.each([
  [0, '0:00'],
  [999, '0:00'],
  [61_000, '1:01'],
  [3_725_000, '1:02:05'],
  [Number.NaN, '0:00'],
  [-5, '0:00'],
])('formatClock(%d) is %s', (milliseconds, expected) => {
  expect(formatClock(milliseconds)).toBe(expected);
});

test.each([
  [0, 'less than a minute'],
  [60_000, '1 minute'],
  [47 * 60_000, '47 minutes'],
  [60 * 60_000, '1 hour'],
  [192 * 60_000, '3 hours, 12 minutes'],
  [50 * 3_600_000, '2 days, 2 hours'],
])('formatLength(%d) is %s', (milliseconds, expected) => {
  expect(formatLength(milliseconds)).toBe(expected);
});

test('counts with the right plural and separators', () => {
  expect(formatCount(1, 'song')).toBe('1 song');
  expect(formatCount(0, 'song')).toBe('0 songs');
  expect(formatCount(12_345, 'song')).toBe('12,345 songs');
});

describe('formatDate', () => {
  test('keeps a plain date on its own day in every time zone', () => {
    expect(formatDate('2025-03-01', 'en-US')).toBe('Mar 1, 2025');
  });

  test('shows a timestamp as a local date', () => {
    const local = new Date(2025, 5, 15, 12).toISOString();
    expect(formatDate(local, 'en-US')).toBe('Jun 15, 2025');
  });

  test('copes with a lone year, nothing and nonsense', () => {
    expect(formatDate('1994', 'en-US')).toBe('1994');
    expect(formatDate(undefined)).toBe('');
    expect(formatDate('soon')).toBe('');
  });

  test('reads the year of a release', () => {
    expect(formatYear('1994-05-10')).toBe('1994');
    expect(formatYear(undefined)).toBe('');
  });
});
