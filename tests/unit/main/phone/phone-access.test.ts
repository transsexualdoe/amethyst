import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { PhoneAccess } from '../../../../src/main/phone/phone-access';
import { put } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

const local = '127.0.0.1';
const running: PhoneAccess[] = [];

async function setup(port = 0) {
  const root = await tempDir();
  const path = await put(join(root, 'sample.mp3'), '12345');
  const addresses = vi.fn(() => [local]);
  const power = { start: vi.fn(() => 123), stop: vi.fn() };
  const onReport = vi.fn();
  const access = new PhoneAccess({
    root, path: join(root, 'phones.json'), host: local, port, power, onReport, addresses,
    library: () => ({ tracks: [], playlists: [], mixes: [] }), onHeard: async () => {},
    find: () => ({ path, cover: null }), shrink: () => null,
  });
  running.push(access);
  return { access, addresses, power, onReport };
}

afterEach(async () => {
  await Promise.all(running.splice(0).map((access) => access.dispose()));
  vi.useRealTimers();
});

async function enable(access: PhoneAccess) {
  access.configure({ enabled: true });
  await vi.waitFor(() => expect(access.report.state).toBe('on'));
  const report = access.report;
  if (report.state !== 'on' || !report.address) throw Error('Expected a phone address');
  return { address: report.address, code: report.code };
}

test('off by default, refreshes the address and code, and stops watching when turned off', async () => {
  const { access, addresses, onReport } = await setup();
  expect(access.report).toEqual({ state: 'off' });
  expect(addresses).not.toHaveBeenCalled();
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  const { address, code } = await enable(access);
  addresses.mockReturnValue([]);
  vi.advanceTimersByTime(10_000);
  expect(onReport).toHaveBeenLastCalledWith(expect.objectContaining({ address: null }));
  addresses.mockReturnValue(['192.168.3.20', '10.0.0.7']);
  vi.advanceTimersByTime(5 * 60_000);
  expect(access.report).toMatchObject({
    address: address.replace(local, '192.168.3.20'),
    otherAddresses: [address.replace(local, '10.0.0.7')],
    code: expect.not.stringMatching(code),
  });
  access.configure({ enabled: false });
  expect(access.report.state).toBe('off');
  addresses.mockClear();
  vi.advanceTimersByTime(20_000);
  expect(addresses).not.toHaveBeenCalled();
});

test('switching off invalidates an unused QR code and leaves no pending listener', async () => {
  const { access } = await setup();
  const { address: previous, code } = await enable(access);
  access.configure({ enabled: false });
  const { address } = await enable(access);
  if (address !== previous) await expect(fetch(previous)).rejects.toThrow();
  const response = await fetch(address + '/pair', {
    method: 'POST', headers: { origin: address }, body: JSON.stringify({ code }),
  });
  expect(response.status).toBe(403);
  access.configure({ enabled: false });
  access.configure({ enabled: true });
  await access.dispose();
  expect(access.report).toEqual({ state: 'off' });
  await expect(fetch(address)).rejects.toThrow();
});

test('prevents automatic sleep for 15 minutes after the latest song, and releases on disable', async () => {
  const { access, power } = await setup();
  const { address, code } = await enable(access);
  const pair = await fetch(address + '/pair', {
    method: 'POST', headers: { origin: address, 'content-type': 'application/json' }, body: JSON.stringify({ code }),
  });
  const headers = { cookie: pair.headers.get('set-cookie')!.split(';')[0]! };
  const song = async () => expect(await (await fetch(address + '/song/aa', { headers })).text()).toBe('12345');
  expect(power.start).not.toHaveBeenCalled();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await song();
  expect(power.start).toHaveBeenCalledWith('prevent-app-suspension');
  vi.advanceTimersByTime(14 * 60_000);
  await song();
  vi.advanceTimersByTime(14 * 60_000);
  expect(power.start).toHaveBeenCalledTimes(1);
  expect(power.stop).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60_000);
  expect(power.stop).toHaveBeenCalledWith(123);
  await song();
  access.configure({ enabled: false });
  expect(power.stop).toHaveBeenCalledTimes(2);
});

test('shows an occupied port and can recover by toggling off and back on', async () => {
  const first = await setup();
  const { address } = await enable(first.access);
  const port = Number(new URL(address).port);
  const { access } = await setup(port);
  access.configure({ enabled: true });
  await vi.waitFor(() => expect(access.report).toEqual({ state: 'failed', reason: 'Another program uses port ' + port + '.' }));
  await first.access.dispose();
  access.configure({ enabled: false });
  expect((await enable(access)).address).toBe(address);
});
