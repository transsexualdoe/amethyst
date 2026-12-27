import { describe, expect, test } from 'vitest';
import { Catalog } from '@/musickit/catalog';
import { apiError, fakeApi, resource, songResource } from '../../../support/fake-api';
import { track } from '../../../support/tracks';

function open(answers: Record<string, unknown>) {
  const fake = fakeApi(answers);
  return { ...fake, catalog: new Catalog({ api: fake.api, storefront: () => 'gb' }) };
}

const album = (id: string, name: string) => resource('albums', id, { name, artistName: 'The Paper Lanterns' });

describe('home', () => {
  const recommendation = (title: string, data: unknown[]) =>
    resource('personal-recommendation', title, { title: { stringForDisplay: title } }, { relationships: { contents: { data } } });

  test('shows recently played music first, then recommendations', async () => {
    const { catalog, requests } = open({
      '/v1/me/recent/played': { data: [album('1', 'Tidewater')] },
      '/v1/me/history/heavy-rotation': { data: [album('2', 'Embers')] },
      '/v1/me/recommendations': {
        data: [recommendation('Made for You', [album('3', 'Mix')]), recommendation('Videos', [resource('music-videos', '9')])],
      },
    });
    const { shelves } = await catalog.home();
    expect(shelves.map(({ title, items }) => `${title}: ${items.map((item) => item.title).join()}`)).toEqual([
      'Recently Played: Tidewater',
      'Heavy Rotation: Embers',
      'Made for You: Mix',
    ]);
    expect(requests.find(({ path }) => path.endsWith('/played'))?.parameters['types']).toContain('library-playlists');
  });

  test('shows what it can when one part fails', async () => {
    const { catalog } = open({
      '/v1/me/recent/played': apiError(500, 'SERVER_ERROR'),
      '/v1/me/recommendations': { data: [recommendation('Made for You', [album('3', 'Mix')])] },
    });
    expect((await catalog.home()).shelves.map(({ title }) => title)).toEqual(['Made for You']);
  });

  test('fails only when nothing could be loaded', async () => {
    const denied = apiError(403, 'ACCESS_DENIED');
    const { catalog } = open({
      '/v1/me/recent/played': denied,
      '/v1/me/history/heavy-rotation': denied,
      '/v1/me/recommendations': denied,
    });
    await expect(catalog.home()).rejects.toMatchObject({ code: 'sign-in-expired' });
  });
});

test('browse separates the song chart from charts of albums and playlists', async () => {
  const { catalog, requests } = open({
    '/v1/catalog/gb/charts': {
      results: {
        songs: [{ name: 'Top Songs', data: [songResource('11', 'Glass Harbour')] }],
        albums: [{ name: 'Top Albums', data: [album('1', 'Tidewater')] }],
        cityCharts: [{ name: 'City Charts', data: [resource('playlists', 'pl.1', { name: 'Top 25: London' })] }],
        playlists: [{ name: 'Empty', data: [] }],
      },
    },
  });
  const page = await catalog.browse('20');
  expect(page.songs).toMatchObject({ title: 'Top Songs', tracks: [{ title: 'Glass Harbour' }] });
  expect(page.shelves.map(({ title }) => title)).toEqual(['Top Albums', 'City Charts']);
  expect(requests[0]?.parameters).toMatchObject({ genre: '20' });
});

test('radio works signed out, without personal stations', async () => {
  const station = (id: string, name: string, isLive: boolean) => resource('stations', id, { name, isLive });
  const { catalog, requests } = open({
    '/v1/catalog/gb/stations': { data: [station('ra.1', 'Harbour Radio', true)] },
    '/v1/catalog/gb/station-genres': { data: [resource('station-genres', '5', { name: 'Jazz' })] },
  });
  const page = await catalog.radio({ signedIn: false });
  expect(page).toMatchObject({ live: [{ title: 'Harbour Radio', live: true }], personal: null, recent: [] });
  expect(page.genres).toEqual([{ id: '5', name: 'Jazz' }]);
  expect(requests.some(({ path }) => path.includes('/me/'))).toBe(false);
});

test('radio lists the personal station once, also when it was played recently', async () => {
  const station = (id: string, name: string) => resource('stations', id, { name });
  const { catalog } = open({
    '/v1/catalog/gb/stations': { data: [station('ra.u-1', 'My Station')] },
    '/v1/me/recent/radio-stations': { data: [station('ra.2', 'Folk'), station('ra.u-1', 'My Station')] },
    '/v1/catalog/gb/station-genres': { data: [] },
  });
  const { personal, recent } = await catalog.radio({ signedIn: true });
  expect(personal?.id).toBe('ra.u-1');
  expect(recent.map(({ id }) => id)).toEqual(['ra.2']);
});

test('search groups results by kind and leaves out missing kinds', async () => {
  const { catalog, requests } = open({
    '/v1/catalog/gb/search': {
      results: {
        songs: { data: [songResource('11', 'Glass Harbour')] },
        albums: { data: [album('1', 'Tidewater')] },
      },
    },
  });
  const page = await catalog.search('  glass   harbour ');
  expect(page.songs.map(({ title }) => title)).toEqual(['Glass Harbour']);
  expect(page.albums).toHaveLength(1);
  expect(page.artists).toEqual([]);
  expect(requests[0]?.parameters).toMatchObject({ term: 'glass harbour', limit: 25 });
});

describe('albums', () => {
  test('loads the album, its songs and related music together', async () => {
    const { catalog, requests } = open({
      '/v1/catalog/gb/albums/1': {
        data: [
          resource(
            'albums',
            '1',
            { name: 'Tidewater', artistName: 'The Paper Lanterns', editorialNotes: { standard: 'A <i>calm</i> record.' } },
            {
              relationships: {
                tracks: { data: [songResource('11', 'Glass Harbour'), resource('music-videos', '12')] },
                artists: { data: [resource('artists', '7')] },
              },
              views: { 'related-albums': { attributes: { title: 'You Might Also Like' }, data: [album('2', 'Embers')] } },
            },
          ),
        ],
      },
    });
    const page = await catalog.album('1', 'catalog');
    expect(page).toMatchObject({
      album: { title: 'Tidewater' },
      tracks: [{ title: 'Glass Harbour' }],
      notes: 'A calm record.',
      artistId: '7',
      shelves: [{ title: 'You Might Also Like' }],
    });
    expect(requests).toHaveLength(1);
  });

  test('loads the rest of a very long album', async () => {
    const all = Array.from({ length: 320 }, (_, index) => songResource(String(index), `Song ${index}`));
    const { catalog } = open({
      '/v1/catalog/gb/albums/1': {
        data: [resource('albums', '1', { name: 'Box' }, { relationships: { tracks: { data: all.slice(0, 300), next: '/more' } } })],
      },
      '/v1/catalog/gb/albums/1/tracks': ({ offset, limit }: { offset: number; limit: number }) => ({
        data: all.slice(offset, offset + limit),
        ...(offset + limit < all.length && { next: '/more' }),
      }),
    });
    expect((await catalog.album('1', 'catalog')).tracks).toHaveLength(320);
  });
});

describe('playlists', () => {
  test('loads every song of a long playlist', async () => {
    const all = Array.from({ length: 230 }, (_, index) => songResource(String(index), `Song ${index}`));
    const { catalog } = open({
      '/v1/catalog/gb/playlists/pl.1': { data: [resource('playlists', 'pl.1', { name: 'Fresh' })] },
      '/v1/catalog/gb/playlists/pl.1/tracks': ({ offset, limit }: { offset: number; limit: number }) => ({
        data: all.slice(offset, offset + limit),
        ...(offset + limit < all.length && { next: '/more' }),
      }),
    });
    const page = await catalog.playlist('pl.1', 'catalog');
    expect(page.playlist.title).toBe('Fresh');
    expect(page.tracks).toHaveLength(230);
  });

  test('shows an empty playlist, for which Apple answers “not found”', async () => {
    const { catalog } = open({
      '/v1/me/library/playlists/p.1': { data: [resource('library-playlists', 'p.1', { name: 'New', canEdit: true })] },
    });
    expect(await catalog.playlist('p.1', 'library')).toMatchObject({ playlist: { canEdit: true }, tracks: [] });
  });
});

test('an artist page has top songs, the latest release and shelves', async () => {
  const view = (title: string, data: unknown[]) => ({ attributes: { title }, data });
  const { catalog } = open({
    '/v1/catalog/gb/artists/7': {
      data: [
        resource(
          'artists',
          '7',
          { name: 'The Paper Lanterns' },
          {
            views: {
              'top-songs': view('Top Songs', [songResource('11', 'Glass Harbour')]),
              'latest-release': view('Latest Release', [album('1', 'Tidewater')]),
              'full-albums': view('Albums', [album('2', 'Embers')]),
              singles: view('Singles & EPs', []),
            },
          },
        ),
      ],
    },
  });
  expect(await catalog.artist('7')).toMatchObject({
    artist: { title: 'The Paper Lanterns' },
    topSongs: [{ title: 'Glass Harbour' }],
    latest: { title: 'Tidewater' },
    shelves: [{ title: 'Albums' }],
  });
});

test('finds the album and artist a song belongs to', async () => {
  const { catalog } = open({
    '/v1/catalog/gb/songs/11': {
      data: [
        {
          ...songResource('11', 'Glass Harbour'),
          relationships: { albums: { data: [album('1', 'Tidewater')] }, artists: { data: [resource('artists', '7')] } },
        },
      ],
    },
  });
  expect(await catalog.placeOf(track('Glass Harbour', { catalogId: '11' }))).toEqual({ albumId: '1', artistId: '7' });
  expect(await catalog.placeOf(track('Home recording'))).toEqual({});
});

test('adds songs and albums to the library in one request', async () => {
  const { catalog, requests } = open({ 'POST /v1/me/library': null });
  await catalog.addToLibrary({ songs: ['11', '12'], albums: ['1'] });
  expect(requests[0]).toMatchObject({
    method: 'POST',
    path: '/v1/me/library',
    parameters: { 'ids[songs]': '11,12', 'ids[albums]': '1' },
  });
});
