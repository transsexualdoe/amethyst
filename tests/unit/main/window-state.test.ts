import { describe, expect, test } from 'vitest';
import { restoreBounds } from '../../../src/main/window-state';

const laptop = { x: 0, y: 0, width: 1920, height: 1040 };
const monitor = { x: 1920, y: 0, width: 2560, height: 1400 };

describe('restoreBounds', () => {
  test('puts the window back where it was', () => {
    const saved = { x: 2000, y: 100, width: 1400, height: 900, maximized: false };
    expect(restoreBounds(saved, [laptop, monitor])).toEqual({ x: 2000, y: 100, width: 1400, height: 900 });
  });

  test('lets the system choose a position when that screen is gone', () => {
    const saved = { x: 2000, y: 100, width: 1400, height: 900, maximized: false };
    expect(restoreBounds(saved, [laptop])).toEqual({ width: 1400, height: 900 });
  });

  test('treats a window whose title bar cannot be reached as lost', () => {
    expect(restoreBounds({ x: 100, y: -500, width: 1400, height: 900, maximized: false }, [laptop])).toEqual({
      width: 1400,
      height: 900,
    });
    expect(restoreBounds({ x: 1900, y: 100, width: 1400, height: 900, maximized: false }, [laptop])).toEqual({
      width: 1400,
      height: 900,
    });
  });

  test('shrinks a window that is larger than the screens left', () => {
    const saved = { x: 0, y: 0, width: 2500, height: 1390, maximized: false };
    expect(restoreBounds(saved, [laptop])).toMatchObject({ width: 1920, height: 1040 });
  });

  test('uses a sensible size the first time, even on a small screen', () => {
    expect(restoreBounds(undefined, [laptop])).toEqual({ width: 1360, height: 860 });
    expect(restoreBounds(undefined, [{ x: 0, y: 0, width: 1280, height: 680 }])).toEqual({ width: 1280, height: 680 });
  });
});
