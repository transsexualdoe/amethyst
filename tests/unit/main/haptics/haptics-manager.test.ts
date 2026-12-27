import type { HapticsStatus } from '@shared/haptics';
import { afterEach, expect, test, vi } from 'vitest';
import { connectToIntiface } from '../../../../src/main/haptics/connection';
import { HapticsManager } from '../../../../src/main/haptics/haptics-manager';
import { FakeIntiface } from '../../../support/fake-intiface';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const until = (check: () => void) => vi.waitFor(check, { timeout: 3_000, interval: 5 });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function start(options: Parameters<typeof FakeIntiface.start>[0] & { maxIntensity?: number } = {}) {
  const intiface = await FakeIntiface.start(options);
  const statuses: HapticsStatus[] = [];
  const manager = new HapticsManager({
    connect: connectToIntiface,
    onStatus: (status) => statuses.push(status),
    retryDelaysMs: [30],
    silenceLimitMs: 150,
    answerLimitMs: 200,
  });
  cleanups.push(() => intiface.stop(), () => manager.dispose());
  const config = { enabled: true, url: intiface.url, maxIntensity: options.maxIntensity ?? 1 };
  manager.configure(config);
  await until(() => expect(manager.status.connection).toBe('connected'));
  /** Keeps driving, as the page does while music plays. */
  const drive = (level: number) => {
    manager.drive(level);
    const timer = setInterval(() => manager.drive(level), 20);
    cleanups.push(async () => clearInterval(timer));
    return () => clearInterval(timer);
  };
  return { intiface, manager, statuses, config, drive };
}

test('is off until it is switched on', async () => {
  const connect = vi.fn();
  const manager = new HapticsManager({ connect, onStatus: () => {} });
  manager.drive(1);
  manager.stop('button');
  manager.configure({ enabled: false, url: 'ws://127.0.0.1:1', maxIntensity: 1 });
  expect(manager.status).toEqual({ connection: 'off', devices: [], stopped: null });
  expect(connect).not.toHaveBeenCalled();
});

test('connects, lists the devices and follows changes to the list', async () => {
  const { intiface, manager } = await start({
    devices: { 0: { name: 'Wand', outputs: { Vibrate: 20 } }, 3: { name: 'Pump', outputs: { Constrict: 5 } } },
  });
  expect(intiface.clientName).toBe('Amethyst');
  expect(manager.status.devices).toEqual([
    { index: 0, name: 'Wand', isSupported: true },
    { index: 3, name: 'Pump', isSupported: false },
  ]);
  intiface.setDevices({ 1: { name: 'Egg', outputs: { Vibrate: 10 } } });
  await until(() => expect(manager.status.devices).toEqual([{ index: 1, name: 'Egg', isSupported: true }]));
  await manager.scan();
  expect(intiface.scans).toBe(1);
});

test('never goes above the limit, and rounds down', async () => {
  const { intiface, manager, config } = await start({ maxIntensity: 0.55 });
  manager.drive(1);
  await until(() => expect(intiface.values).toEqual([11]));
  manager.configure({ ...config, maxIntensity: 0.33 });
  manager.drive(1);
  await until(() => expect(intiface.values).toEqual([11, 6]));
  manager.drive(5);
  manager.drive(Number.NaN);
  await pause(80);
  expect(Math.max(...intiface.values)).toBe(11);
  expect(intiface.values.at(-1)).toBeLessThanOrEqual(6);
});

test('lowering the limit slows running devices at once', async () => {
  const { intiface, manager, config } = await start();
  manager.drive(1);
  await until(() => expect(intiface.values).toEqual([20]));
  manager.configure({ ...config, maxIntensity: 0.5 });
  await until(() => expect(intiface.values).toEqual([20, 10]));
});

test('drives every motor, forwards only, and leaves other outputs alone', async () => {
  const { intiface, manager } = await start({
    devices: {
      0: { name: 'Both', outputs: { Vibrate: 20, Rotate: 10, Constrict: 5, Temperature: 9 } },
      1: { name: 'Slow', outputs: { Oscillate: 4 } },
    },
  });
  manager.drive(0.5);
  await until(() => expect(intiface.received).toHaveLength(3));
  expect(intiface.received).toEqual(
    expect.arrayContaining([
      { type: 'output', device: 0, output: 'Vibrate', value: 10 },
      { type: 'output', device: 0, output: 'Rotate', value: 5 },
      { type: 'output', device: 1, output: 'Oscillate', value: 2 },
    ]),
  );
});

test('sends only changes, and only the newest one', async () => {
  const { intiface, manager } = await start();
  for (let step = 0; step <= 200; step += 1) manager.drive(step / 200);
  manager.drive(1);
  await until(() => expect(intiface.values.at(-1)).toBe(20));
  await pause(60);
  expect(intiface.values.length).toBeLessThan(5);
});

test('stops when the music stops, and goes on when it returns', async () => {
  const { intiface, manager, drive } = await start();
  const quit = drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
  quit();
  manager.drive(null);
  await until(() => expect(intiface.received.at(-1)).toEqual({ type: 'stop' }));
  await pause(60);
  expect(intiface.isMoving).toBe(false);
  drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
});

test('the stop button wins over everything until the user resumes', async () => {
  const { intiface, manager, drive } = await start();
  drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
  manager.stop('button');
  await until(() => expect(intiface.isMoving).toBe(false));
  await pause(100);
  expect(intiface.received.at(-1)).toEqual({ type: 'stop' });
  expect(manager.status.stopped).toBe('button');
  manager.resume();
  await until(() => expect(intiface.isMoving).toBe(true));
  expect(manager.status.stopped).toBeNull();
});

test('the stop button always sends a stop, even when everything seems still', async () => {
  const { intiface, manager } = await start();
  manager.stop('button');
  manager.stop('button');
  await until(() => expect(intiface.stops).toBe(2));
});

test('stops by itself when the page falls silent', async () => {
  const { intiface, manager } = await start();
  manager.drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
  await until(() => expect(intiface.received.at(-1)).toEqual({ type: 'stop' }));
  expect(manager.status.stopped).toBeNull();
});

test('hangs up when a stop is not confirmed, which makes Intiface stop the devices', async () => {
  const { intiface, manager, drive } = await start();
  drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
  intiface.isFrozen = true;
  manager.stop('button');
  await until(() => expect(intiface.received.at(-1)).toEqual({ type: 'gone' }));
  expect(intiface.isMoving).toBe(false);
});

test('a lost connection keeps the devices still after reconnecting, until the user resumes', async () => {
  const { intiface, manager, statuses, drive } = await start();
  drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
  intiface.hangUp();
  await until(() => expect(statuses.at(-1)).toMatchObject({ connection: 'waiting', stopped: 'connection-lost', devices: [] }));
  await until(() => expect(manager.status.connection).toBe('connected'));
  const before = intiface.values.length;
  await pause(100);
  expect(intiface.values).toHaveLength(before);
  manager.resume();
  await until(() => expect(intiface.isMoving).toBe(true));
});

test('waits for Intiface to start', async () => {
  const placeholder = await FakeIntiface.start();
  const { port, url } = placeholder;
  await placeholder.stop();
  const manager = new HapticsManager({ connect: connectToIntiface, onStatus: () => {}, retryDelaysMs: [30] });
  cleanups.push(() => manager.dispose());
  manager.configure({ enabled: true, url, maxIntensity: 1 });
  await until(() => expect(manager.status.connection).toBe('waiting'));
  const intiface = await FakeIntiface.start({ port });
  cleanups.push(() => intiface.stop());
  await until(() => expect(manager.status.connection).toBe('connected'));
  expect(manager.status.stopped).toBeNull();
});

test('gives up on a server that never answers', async () => {
  const intiface = await FakeIntiface.start();
  intiface.isFrozen = true;
  const manager = new HapticsManager({ connect: connectToIntiface, onStatus: () => {}, answerLimitMs: 50, retryDelaysMs: [5_000] });
  cleanups.push(() => intiface.stop(), () => manager.dispose());
  manager.configure({ enabled: true, url: intiface.url, maxIntensity: 1 });
  await until(() => expect(manager.status.connection).toBe('waiting'));
  await until(() => expect(intiface.connections).toBe(0));
});

test('hangs up when the connection opens after it gave up', async () => {
  const intiface = await FakeIntiface.start({ openDelayMs: 150 });
  const manager = new HapticsManager({ connect: connectToIntiface, onStatus: () => {}, answerLimitMs: 50, retryDelaysMs: [5_000] });
  cleanups.push(() => intiface.stop(), () => manager.dispose());
  manager.configure({ enabled: true, url: intiface.url, maxIntensity: 1 });
  await until(() => expect(manager.status.connection).toBe('waiting'));
  await pause(300);
  expect(intiface.connections).toBe(0);
});

test('refuses addresses that are not for websockets', () => {
  const connect = vi.fn();
  const manager = new HapticsManager({ connect, onStatus: () => {} });
  manager.configure({ enabled: true, url: 'https://example.com', maxIntensity: 1 });
  expect(manager.status.connection).toBe('bad-address');
  expect(connect).not.toHaveBeenCalled();
});

test.each(['switching off', 'quitting'])('%s stops the devices before hanging up', async (way) => {
  const { intiface, manager, config, drive } = await start();
  drive(1);
  await until(() => expect(intiface.isMoving).toBe(true));
  if (way === 'quitting') await manager.dispose();
  else manager.configure({ ...config, enabled: false });
  await until(() => expect(intiface.received.slice(-2)).toEqual([{ type: 'stop' }, { type: 'gone' }]));
  expect(manager.status.connection).toBe('off');
});
