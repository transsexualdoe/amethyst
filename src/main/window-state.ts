import type { Rectangle } from 'electron';
import type { WindowState } from './storage/settings-store';

const DEFAULT_SIZE = { width: 1360, height: 860 };
/** Enough of the title bar to grab with the mouse. */
const GRAB_WIDTH = 120;
const GRAB_HEIGHT = 32;
/** Windows places snapped windows a few pixels past the edge of the screen. */
const EDGE_TOLERANCE = 16;

/**
 * Works out where to open the window. The position is left out, so that the
 * system chooses one, when the saved spot is on a screen that is gone.
 *
 * @param workAreas usable area of each screen, with the main screen first
 */
export function restoreBounds(saved: WindowState | undefined, workAreas: Rectangle[]): Partial<Rectangle> {
  const wanted = saved ?? DEFAULT_SIZE;
  const home = saved && workAreas.find((area) => canReachTitleBar(saved, area));
  const area = home ?? workAreas[0];
  const size = {
    width: Math.min(wanted.width, area?.width ?? wanted.width),
    height: Math.min(wanted.height, area?.height ?? wanted.height),
  };
  return home ? { x: saved.x, y: saved.y, ...size } : size;
}

function canReachTitleBar(window: Rectangle, area: Rectangle): boolean {
  const visibleWidth = Math.min(window.x + window.width, area.x + area.width) - Math.max(window.x, area.x);
  const top = window.y;
  return (
    visibleWidth >= GRAB_WIDTH && top >= area.y - EDGE_TOLERANCE && top <= area.y + area.height - GRAB_HEIGHT
  );
}
