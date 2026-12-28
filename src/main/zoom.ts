import type { TextSize } from '@shared/settings';
import type { BrowserWindow } from 'electron';

const FACTORS: Record<TextSize, number> = { normal: 1, large: 1.15, larger: 1.3 };
/** The layout needs this many of its own pixels, so a small window is zoomed less. */
const MIN_WIDTH = 980;
const MIN_HEIGHT = 520;

export function zoomFactor(size: TextSize, width: number, height: number): number {
  return Math.max(1, Math.min(FACTORS[size], width / MIN_WIDTH, height / MIN_HEIGHT));
}

/** Makes text, icons and buttons grow together. */
export function applyZoom(window: BrowserWindow, size: TextSize): void {
  if (window.isDestroyed()) return;
  const { width, height } = window.getContentBounds();
  window.webContents.setZoomFactor(zoomFactor(size, width, height));
}
