import { describe, expect, test } from 'vitest';
import { zoomFactor } from '../../../src/main/zoom';

describe('zoomFactor', () => {
  test('gives each text size its zoom in a roomy window', () => {
    expect(zoomFactor('normal', 1600, 900)).toBe(1);
    expect(zoomFactor('large', 1600, 900)).toBe(1.15);
    expect(zoomFactor('larger', 1600, 900)).toBe(1.3);
  });

  test('zooms less in a small window, so the page keeps 980 by 520 of its own pixels', () => {
    expect(zoomFactor('larger', 1200, 600), 'held back by the height').toBeCloseTo(600 / 520);
    expect(zoomFactor('larger', 1100, 900)).toBeCloseTo(1100 / 980);
    expect(zoomFactor('larger', 980, 900), 'the smallest width the layout was built for').toBe(1);
  });

  test('never shrinks the page', () => {
    expect(zoomFactor('larger', 640, 400)).toBe(1);
  });
});
