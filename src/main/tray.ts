import { app, Menu, nativeImage, Tray } from 'electron';

/** The tray remains available even when there are no windows. */
export function createTray(icon: string, openWindow: () => void): Tray {
  const image = nativeImage.createFromPath(icon);
  const tray = new Tray(image.resize({ width: 32, height: 32 }));
  tray.setToolTip('Amethyst · Phone access is on');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Amethyst', click: openWindow },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]));
  tray.on('click', openWindow);
  return tray;
}
