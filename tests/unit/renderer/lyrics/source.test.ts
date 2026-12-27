import { describe, expect, test, vi } from 'vitest';
import { LyricsSource } from '@/lyrics/source';
import { musicError } from '@/musickit/errors';
import { track } from '../../../support/tracks';

const ttml =
  '<tt xmlns="http://www.w3.org/ns/ttml"><body><div><p begin="1.0" end="2.0">Paper boats</p></div></body></tt>';
const song = track('Glass Harbour', {
  catalogId: '900100',
  artist: 'The Paper Lanterns',
  album: 'Tidewater',
  durationMs: 201_500,
});

function open(options: { apple?: () => Promise<unknown>; lrclib?: () => Promise<Response>; useLrclib?: boolean } = {}) {
  const get = vi.fn((_path: string) => (options.apple ?? (() => Promise.reject(musicError('refused'))))());
  const fetch = vi.fn((_url: URL) => (options.lrclib ?? (() => Promise.resolve(new Response('{}', { status: 404 }))))());
  const source = new LyricsSource({ api: { get: get as never }, storefront: () => 'gb', fetch: fetch as never });
  return { get, fetch, find: () => source.find(song, options.useLrclib ?? false), source };
}

const lrclibAnswer = (body: object) => () => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));

describe('LyricsSource', () => {
  test('uses Apple when Apple provides lyrics', async () => {
    const { get, fetch, find } = open({
      apple: () => Promise.resolve({ data: [{ attributes: { ttml } }] }),
      useLrclib: true,
    });
    expect(await find()).toMatchObject({ state: 'found', source: 'Apple Music', lyrics: { kind: 'synced' } });
    expect(get).toHaveBeenCalledWith('/v1/catalog/gb/songs/900100/syllable-lyrics', undefined, undefined);
    expect(fetch).not.toHaveBeenCalled();
  });

  test('sends nothing to LRCLIB unless the listener allowed it', async () => {
    const { fetch, find } = open({ useLrclib: false });
    expect(await find()).toEqual({ state: 'none', lrclibAllowed: false });
    expect(fetch).not.toHaveBeenCalled();
  });

  test('asks LRCLIB with only the details it needs', async () => {
    const { fetch, find } = open({
      useLrclib: true,
      lrclib: lrclibAnswer({ syncedLyrics: '[00:01.00]Paper boats', plainLyrics: 'Paper boats', instrumental: false }),
    });
    expect(await find()).toMatchObject({ state: 'found', source: 'LRCLIB', lyrics: { kind: 'synced' } });
    const url = fetch.mock.calls[0]![0];
    expect(url.origin + url.pathname).toBe('https://lrclib.net/api/get');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      artist_name: 'The Paper Lanterns',
      track_name: 'Glass Harbour',
      album_name: 'Tidewater',
      duration: '202',
    });
  });

  test('falls back to plain text, and recognises instrumentals', async () => {
    const plain = open({ useLrclib: true, lrclib: lrclibAnswer({ syncedLyrics: null, plainLyrics: 'Paper boats' }) });
    expect(await plain.find()).toMatchObject({ state: 'found', lyrics: { kind: 'plain' } });
    const instrumental = open({ useLrclib: true, lrclib: lrclibAnswer({ instrumental: true }) });
    expect(await instrumental.find()).toEqual({ state: 'instrumental' });
  });

  test('stops asking Apple for the session once Apple refuses', async () => {
    const { get, find, source } = open();
    await find();
    await source.find(track('Another', { catalogId: '2' }), false);
    expect(get).toHaveBeenCalledTimes(1);
  });

  test('remembers what it found', async () => {
    const { fetch, find } = open({ useLrclib: true, lrclib: lrclibAnswer({ plainLyrics: 'Paper boats' }) });
    await find();
    await find();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test('looks again once the artist of a file is known', async () => {
    const { fetch, source } = open({ useLrclib: true });
    const mine = track('Mine', { source: 'file', artist: 'Unknown Artist' });
    await source.find(mine, true);
    await source.find({ ...mine, artist: 'Juniper Static' }, true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  test('leaves out a length that is not known, which LRCLIB would refuse', async () => {
    const { fetch, source } = open({ useLrclib: true });
    await source.find({ ...song, durationMs: 0 }, true);
    expect(fetch.mock.calls[0]![0].searchParams.has('duration')).toBe(false);
  });

  test('reports a lost connection and tries again next time', async () => {
    let online = false;
    const { find } = open({
      useLrclib: true,
      lrclib: () => (online ? lrclibAnswer({ plainLyrics: 'Paper boats' })() : Promise.reject(new TypeError('Failed to fetch'))),
    });
    expect(await find()).toEqual({ state: 'failed' });
    online = true;
    expect(await find()).toMatchObject({ state: 'found' });
  });

  test('has nothing to look up for live radio', async () => {
    const { get, fetch, source } = open({ useLrclib: true });
    expect(await source.find(track('Harbour Radio', { live: true }), true)).toEqual({ state: 'none', lrclibAllowed: true });
    expect(get).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
