import { expect, test } from './support/app';

test('keeps the page away from the computer, and other sites away from the page', async ({ launch }) => {
  const app = await launch();
  const { page, electron } = app;
  expect(await page.evaluate('[typeof require, typeof process, typeof module]')).toEqual(['undefined', 'undefined', 'undefined']);

  await electron.evaluate(({ shell }) => {
    const opened: string[] = [];
    Object.assign(globalThis, { opened });
    shell.openExternal = async (url) => void opened.push(url);
  });
  const opened = () => electron.evaluate(() => (globalThis as unknown as { opened: string[] }).opened);
  await page.evaluate(`window.open('https://example.com/a')`);
  await page.evaluate(`window.open('file:///C:/Windows/System32')`);
  await page.evaluate(`window.open('ms-settings:about')`);
  await page.evaluate(`window.amethyst.openExternal('file:///C:/Windows/System32/calc.exe').catch(() => null)`);
  await expect.poll(opened).toEqual(['https://example.com/a']);
  expect(electron.windows()).toHaveLength(1);

  await page.evaluate(`void (window.location.href = 'https://example.com/b')`);
  await page.waitForTimeout(300);
  expect(page.url()).toContain('http://amethyst.localhost');

  const loaded = await page.evaluate(`new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://example.com/evil.js';
    script.onload = () => resolve('loaded');
    script.onerror = () => resolve('blocked');
    document.head.append(script);
  })`);
  expect(loaded).toBe('blocked');
  expect(app.apple.blocked, 'the page never asks for it').toEqual([]);
  expect(await page.evaluate(`fetch('https://example.com/steal').then(() => 'sent', () => 'blocked')`)).toBe('blocked');
  expect(app.apple.blocked).toEqual([]);
});
