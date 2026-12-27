// Draws the pictures of the installer into build/installer. Run it after changing them:
//   npx electron scripts/installer-art.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, nativeImage } from 'electron';

const CANVAS = '#0b0a0f';
const folder = join(import.meta.dirname, '../build');
const icon = await readFile(join(folder, 'icon.svg'), 'utf8');
const gem = icon.match(/<g id="gem"[^>]*>([\s\S]*?)<\/g>/)?.[1];
if (!gem) throw new Error('The icon has no gem');

const top = `
  <div style="position:absolute;inset:0;background:linear-gradient(#2a1a4b,${CANVAS} 96%)"></div>
  <div style="position:absolute;left:50px;top:-92px;width:380px;height:380px;background:radial-gradient(closest-side,#a855f799,#a855f700)"></div>
  <div style="position:absolute;inset:0;background:linear-gradient(#0b0a0f00 55%,${CANVAS} 97%)"></div>
  <svg style="position:absolute;left:184px;top:40px;filter:drop-shadow(0 14px 26px #0009)" width="112" height="112" viewBox="4 4 40 40">${gem}</svg>
  <div style="position:absolute;top:158px;width:100%;text-align:center;font-size:29px;font-weight:600;letter-spacing:-.4px;color:#f4f2f8">Amethyst</div>
  <div style="position:absolute;top:199px;width:100%;text-align:center;font-size:13px;color:#cda4ff">Your music, beautifully</div>`;

/** @param {string} text @param {boolean} isMain */
const button = (text, isMain) => `
  <div style="position:absolute;inset:0;box-sizing:border-box;border-radius:9px;display:grid;place-items:center;font-weight:600;${
    isMain
      ? 'font-size:15px;color:#fff;background:linear-gradient(#a855f7,#7c3aed);box-shadow:inset 0 1px #ffffff40'
      : 'font-size:13px;color:#f4f2f8;background:#1b1823;border:1px solid #ffffff1f'
  }">${text}</div>`;

/** @param {boolean} isOpen */
const toggle = (isOpen) => `
  <div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:7px;font-size:13px;color:#cda4ff">Advanced
    <svg width="10" height="6" viewBox="0 0 10 6" fill="none" stroke="#cda4ff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${isOpen ? 'M1 5l4-4 4 4' : 'M1 1l4 4 4-4'}"/></svg>
  </div>`;

/** @param {boolean} isOn */
const radio = (isOn) => `
  <div style="position:absolute;inset:0;box-sizing:border-box;border-radius:50%;${isOn ? 'border:5px solid #a855f7;background:#fff' : 'border:1.5px solid #8a859c'}"></div>`;

const pictures = [
  { name: 'top', width: 480, height: 236, html: top },
  { name: 'install', width: 200, height: 44, html: button('Install', true) },
  { name: 'open', width: 200, height: 44, html: button('Open Amethyst', true) },
  { name: 'uninstall', width: 200, height: 44, html: button('Uninstall', true) },
  { name: 'done', width: 200, height: 44, html: button('Close', true) },
  { name: 'close', width: 96, height: 32, html: button('Close', false) },
  { name: 'cancel', width: 96, height: 32, html: button('Cancel', false) },
  { name: 'folder', width: 132, height: 32, html: button('Change folder…', false) },
  { name: 'advanced-closed', width: 132, height: 28, html: toggle(false) },
  { name: 'advanced-open', width: 132, height: 28, html: toggle(true) },
  { name: 'radio-on', width: 16, height: 16, html: radio(true) },
  { name: 'radio-off', width: 16, height: 16, html: radio(false) },
];

/**
 * A picture in the only format that the installer reads: rows from the bottom up, without transparency.
 * @param {Buffer} pixels
 * @param {number} width
 * @param {number} height
 */
function toBmp(pixels, width, height) {
  const row = Math.ceil((width * 3) / 4) * 4;
  const bmp = Buffer.alloc(54 + row * height);
  bmp.write('BM');
  bmp.writeUInt32LE(bmp.length, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      pixels.copy(bmp, 54 + (height - 1 - y) * row + x * 3, (y * width + x) * 4, (y * width + x) * 4 + 3);
    }
  }
  return bmp;
}

app.commandLine.appendSwitch('force-device-scale-factor', '1');

async function draw() {
  const window = new BrowserWindow({ show: false, width: 800, height: 600 });
  window.webContents.debugger.attach();
  // A hidden window paints only once, so all pictures are on one sheet: the top, and the others in a column beside it.
  const placed = pictures.map((picture, i) => ({ ...picture, x: i ? 488 : 0, y: i ? (i - 1) * 50 : 0 }));
  const sheet = placed.map(
    ({ x, y, width, height, html }) =>
      `<div style="position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px;overflow:hidden">${html}</div>`,
  );
  const page = `<!doctype html><meta charset="utf-8"><body style="background:${CANVAS};font-family:'Segoe UI'">${sheet.join('')}`;
  await window.loadURL(`data:text/html;base64,${Buffer.from(page).toString('base64')}`);
  const { data } = await window.webContents.debugger.sendCommand('Page.captureScreenshot', {
    clip: { x: 0, y: 0, width: 700, height: 580, scale: 1 },
  });
  const image = nativeImage.createFromBuffer(Buffer.from(data, 'base64'));
  if (image.getSize().width !== 700) throw new Error('The pictures have the wrong size');
  for (const { name, x, y, width, height } of placed) {
    const pixels = image.crop({ x, y, width, height }).toBitmap();
    await writeFile(join(folder, 'installer', `${name}.bmp`), toBmp(pixels, width, height));
  }
  app.quit();
}

// Electron gets ready only after this file has run to its end, so nothing here may wait for it.
app.whenReady().then(draw).catch((error) => {
  console.error(error);
  app.exit(1);
});
