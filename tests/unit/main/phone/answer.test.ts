import { join } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { answerPhone, type PhoneServices } from '../../../../src/main/phone/answer';
import { Pairing } from '../../../../src/main/phone/pairing';
import { phonePolicy } from '../../../../src/shared/csp';
import { PIXEL, put } from '../../../support/audio-files';
import { tempDir } from '../../../support/temp-dir';

const HOST = '192.168.1.3:47800';
const ORIGIN = 'http://' + HOST;
const FROM = '192.168.1.4';
const library = vi.fn(() => ({ tracks: [], playlists: [], mixes: [] }));
const onSong = vi.fn();
const onHeard = vi.fn(async () => {});
let services: PhoneServices & { port: number };
let cookie: string;

function ask(path: string, method = 'GET', headers = {}, body?: string, from = FROM) {
  const request = new Request(ORIGIN + path, { method, headers: { host: HOST, ...headers }, body });
  return answerPhone(request, from, services);
}

function pair(code: string, origin = ORIGIN) {
  return ask('/pair', 'POST', { origin, 'user-agent': 'iPhone' }, JSON.stringify({ code }));
}

beforeEach(async () => {
  vi.clearAllMocks();
  const root = await tempDir();
  const path = await put(join(root, 'music.mp3'), '12345678');
  const cover = await put(join(root, 'cover.png'), PIXEL);
  await put(join(root, 'phone.html'), 'phone page');
  await put(join(root, 'index.html'), 'PC page');
  await put(join(root, 'assets', 'main.js'), 'app');
  await put(join(root, 'apple-touch-icon.png'), PIXEL);
  services = {
    root, pairing: await Pairing.open(join(root, 'phones.json')), library, onSong, onHeard,
    addresses: () => ['192.168.1.3'], port: 47800,
    find: (id) => id === 'aa' ? { path, cover } : undefined,
    shrink: () => null,
  };
  const response = await pair(services.pairing.code().text);
  expect(response.status).toBe(204);
  const setCookie = response.headers.get('set-cookie')!;
  expect(setCookie).toContain('; HttpOnly; SameSite=Strict; Path=/; Max-Age=31536000');
  cookie = setCookie.split(';')[0]!;
});

test('rejects unknown hosts and remote networks before routing or checking a cookie', async () => {
  expect((await ask('/', 'GET', {}, undefined, '8.8.8.8')).status).toBe(403);
  expect((await ask('/missing', 'GET', { host: 'evil.example:47800' })).status).toBe(403);
  expect((await ask('/library', 'GET', { cookie, host: '192.168.1.3:1234' })).status).toBe(403);
  expect((await ask('/song/aa', 'GET', { cookie, 'x-forwarded-for': FROM }, undefined, '8.8.8.8')).status).toBe(403);
  expect(onSong).not.toHaveBeenCalled();
  expect(library).not.toHaveBeenCalled();
});

test.each([false, true])('serves just the phone page and static assets (paired %s)', async (paired) => {
  const get = (path: string) => ask(path, 'GET', paired ? { cookie } : {});
  const page = await get('/');
  expect(await page.text()).toBe('phone page');
  expect(page.headers.get('content-type')).toContain('text/html');
  expect(page.headers.get('content-security-policy')).toBe(phonePolicy());
  expect(page.headers.get('referrer-policy')).toBe('same-origin');
  expect(phonePolicy()).toContain("default-src 'self'");
  expect(phonePolicy()).toContain("img-src 'self' https://*.mzstatic.com");
  expect(phonePolicy()).not.toContain('unsafe-inline');
  const asset = await get('/assets/main.js');
  expect(await asset.text()).toBe('app');
  expect(asset.headers.get('content-type')).toContain('javascript');
  expect((await get('/apple-touch-icon.png')).status).toBe(200);
  for (const path of ['/index.html', '/phone.html', '/assets/..%2findex.html', '/assets/..%2f..%2fpackage.json',
    '/phones.json', '/assets/missing.js', '/pair', '/music.mp3', '/song/aa/secret']) {
    expect((await get(path)).status, path).toBe(404);
  }
  expect((await ask('/library', 'POST', { cookie })).status).toBe(404);
  expect((await ask('/song/aa', 'POST', { cookie })).status).toBe(404);
});

test('pairing is same-origin and the body cannot exceed 1 KB', async () => {
  const code = services.pairing.code().text;
  expect((await pair(code, 'http://example.test')).status).toBe(403);
  expect((await pair(code, 'null')).status).toBe(403);
  expect((await ask('/pair', 'POST', {}, JSON.stringify({ code }))).status).toBe(403);
  expect((await pair('wrong')).status).toBe(403);
  expect((await ask('/pair', 'POST', { origin: ORIGIN }, 'x')).status).toBe(403);
  expect((await pair('é'.repeat(520))).status).toBe(413);
  expect((await pair(code)).status).toBe(204);
  expect((await pair(code)).status).toBe(403);
  expect(services.pairing.phones[1]?.name).toBe('iPhone');
});

test.each(['/library', '/song/aa', '/cover/aa'])('protects GET and HEAD for %s and enforces removal', async (path) => {
  expect((await ask(path)).status).toBe(401);
  expect((await ask(path, 'HEAD', { cookie: cookie + 'a' })).status).toBe(401);
  expect((await ask(path, 'GET', { cookie: 'other-' + cookie })).status).toBe(401);
  const head = await ask(path, 'HEAD', { cookie });
  expect(head.status).toBe(200);
  expect(head.body).toBeNull();
  expect(library).not.toHaveBeenCalled();
  expect(onSong).not.toHaveBeenCalled();
  await services.pairing.remove(services.pairing.phones[0]!.id);
  expect((await ask(path, 'GET', { cookie })).status).toBe(401);
});

test('returns the current library and files only to paired phones', async () => {
  const get = (path: string) => ask(path, 'GET', { cookie: 'x=1; ' + cookie + '; y=2' });
  const result = await get('/library');
  expect(result.headers.get('cache-control')).toBe('no-store');
  expect(await result.json()).toEqual({ tracks: [], playlists: [], mixes: [] });
  expect(library).toHaveBeenCalledOnce();
  expect((await get('/song/missing')).status).toBe(404);
  expect(Buffer.from(await (await get('/cover/aa?size=48')).arrayBuffer())).toEqual(PIXEL);
  expect(onSong).not.toHaveBeenCalled();
  const song = await get('/song/aa');
  expect(await song.text()).toBe('12345678');
  expect(song.headers.get('access-control-allow-origin')).toBe(ORIGIN);
  expect(onSong).toHaveBeenCalledOnce();
});

describe('songs heard on the phone', () => {
  const tell = (body: unknown, headers = {}) =>
    ask('/heard', 'POST', { origin: ORIGIN, cookie, ...headers }, typeof body === 'string' ? body : JSON.stringify(body));

  test('are counted under the name the PC has for them', async () => {
    expect((await tell({ id: 'aa', event: 'played' })).status).toBe(204);
    expect((await tell({ id: 'aa', event: 'skipped' })).status).toBe(204);
    expect(onHeard.mock.calls).toEqual([['file:aa', 'played'], ['file:aa', 'skipped']]);
  });

  test('only count when a paired phone says so from the phone page', async () => {
    const play = { id: 'aa', event: 'played' };
    expect((await tell(play, { cookie: '' })).status).toBe(401);
    expect((await tell(play, { origin: 'http://example.test' })).status).toBe(403);
    expect((await tell(play, { origin: '' })).status).toBe(403);
    await services.pairing.remove(services.pairing.phones[0]!.id);
    expect((await tell(play)).status).toBe(401);
    expect(onHeard).not.toHaveBeenCalled();
  });

  test('only count for songs in the library, and only as played or skipped', async () => {
    expect((await tell({ id: 'missing', event: 'played' })).status).toBe(404);
    expect((await tell({ id: '../aa', event: 'played' })).status).toBe(400);
    expect((await tell({ id: 'aa', event: 'deleted' })).status).toBe(400);
    expect((await tell('not json')).status).toBe(400);
    expect((await tell({ id: 'aa', event: 'played', note: 'x'.repeat(1100) })).status).toBe(413);
    expect((await ask('/heard', 'GET', { cookie })).status).toBe(404);
    expect(onHeard).not.toHaveBeenCalled();
  });
});
