import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { truncate } from 'node:fs/promises';
import { get, type IncomingMessage } from 'node:http';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { PhoneServices } from '../../../../src/main/phone/answer';
import { Pairing } from '../../../../src/main/phone/pairing';
import { PhoneServer } from '../../../../src/main/phone/server';
import { put } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});

const HOST = '127.0.0.1';
let services: PhoneServices;
let server: PhoneServer;
let port: number;
let origin: string;
let cookie: string;
let path: string;

beforeEach(async () => {
  vi.clearAllMocks();
  const root = await tempDir();
  path = await put(join(root, 'song.mp3'), '0123456789');
  const pairing = await Pairing.open(join(root, 'phones.json'));
  services = {
    root, pairing, addresses: () => [HOST],
    library: () => ({ tracks: [], playlists: [], mixes: [] }),
    find: (id) => id === 'aa' ? { path, cover: null } : undefined,
    onSong: vi.fn(), onHeard: async () => {}, shrink: () => null,
  };
  server = new PhoneServer(services);
  port = await server.listen(0, HOST);
  origin = `http://${HOST}:${port}`;
  const response = await fetch(origin + '/pair', {
    method: 'POST', headers: { origin }, body: JSON.stringify({ code: pairing.code().text }),
  });
  expect(response.status).toBe(204);
  cookie = response.headers.get('set-cookie')!.split(';')[0]!;
});

afterEach(async () => {
  await server.close();
  vi.restoreAllMocks();
});

test('forwards ranges for seeking and keeps authentication out of URLs', async () => {
  const response = await fetch(origin + '/song/aa', { headers: { cookie, range: 'bytes=2-5' } });
  expect(response.status).toBe(206);
  expect(response.headers.get('content-range')).toBe('bytes 2-5/10');
  expect(await response.text()).toBe('2345');
  expect((await fetch(origin + '/song/aa?' + cookie)).status).toBe(401);
});

test('refuses oversized pairing requests even with chunked transfer', async () => {
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(1000));
      controller.enqueue(new Uint8Array(25));
      controller.close();
    },
  });
  const init = { method: 'POST', headers: { origin }, body, duplex: 'half' as const };
  expect((await fetch(origin + '/pair', init)).status).toBe(413);
});

test('rejects a port already in use', async () => {
  const second = new PhoneServer(services);
  await expect(second.listen(port, HOST)).rejects.toMatchObject({ code: 'EADDRINUSE' });
  await second.close();
});

test('switching off during start leaves no listener', async () => {
  const second = new PhoneServer(services);
  const starting = second.listen(0, HOST);
  await second.close();
  const startedPort = await starting;
  try {
    await expect(fetch(`http://${HOST}:${startedPort}/library`)).rejects.toThrow();
  } finally {
    await second.close();
  }
});

function openSong(): Promise<IncomingMessage> {
  return new Promise((resolve, reject) => {
    get(origin + '/song/aa', { headers: { cookie } }, resolve).on('error', reject);
  });
}

test.each(['skip', 'remove', 'off'])('closes the song and socket quietly on %s', async (action) => {
  const warn = vi.spyOn(console, 'warn');
  const error = vi.spyOn(console, 'error');
  await truncate(path, 32 * 1024 * 1024);
  const transfer = await openSong();
  const closed = new Promise<void>((resolve) => transfer.once('close', resolve));
  await once(transfer, 'data');
  transfer.pause();
  const stream = vi.mocked(createReadStream).mock.results[0]!.value;
  expect(stream.closed).toBe(false);
  if (action === 'skip') transfer.destroy();
  if (action === 'remove') server.dropPhone(services.pairing.phones[0]!.id);
  if (action === 'off') await server.close();
  transfer.resume();
  await closed;
  expect(transfer.complete).toBe(false);
  await vi.waitFor(() => expect(stream.closed).toBe(true));
  expect(stream.bytesRead).toBeLessThan(32 * 1024 * 1024);
  expect(warn).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});
