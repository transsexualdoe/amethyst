import { BrowserWindow } from 'electron';

const PAGE = `<!doctype html>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Amethyst</title>
<style>
  body { margin: 0; height: 100vh; display: grid; place-content: center; gap: 10px; text-align: center;
         background: radial-gradient(circle at 50% 0, #2a1a45, #0b0a10 70%); color: #f4f2f8;
         font: 14px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; user-select: none; }
  b { font-size: 20px; letter-spacing: -0.01em }
  span { color: #a9a3b8 }
</style>
<b>Amethyst</b><span>Getting secure playback ready. This happens once.</span>`;

/** Shows a small message if `task` takes longer than a moment. */
export async function withSplash<T>(task: Promise<T>, delayMs = 900): Promise<T> {
  let splash: BrowserWindow | undefined;
  const timer = setTimeout(() => {
    splash = new BrowserWindow({
      width: 420,
      height: 180,
      frame: false,
      resizable: false,
      backgroundColor: '#0b0a10',
      webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
    });
    // Loading fails if the window is no longer needed by then.
    splash.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(PAGE)}`).catch(() => undefined);
  }, delayMs);
  try {
    return await task;
  } finally {
    clearTimeout(timer);
    splash?.destroy();
  }
}
