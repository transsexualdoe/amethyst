import { describe, expect, test } from 'vitest';
import { addToApplePlaylist, createApplePlaylist, loadLibrary } from '@/musickit/library';
import { apiError, fakeApi, resource } from '../../../support/fake-api';
import { track } from '../../../support/tracks';

const albums = { data: [resource('library-albums', 'l.1', { name: 'Tidewater', artistName: 'The Paper Lanterns', dateAdded: '2025-01-02' })], meta: { total: 1 } };
const playlists = { data: [resource('library-playlists', 'p.1', { name: 'Mine', canEdit: true })], meta: { total: 1 } };
const song = resource('library-songs', 'i.1', { name: 'Glass Harbour', artistName: 'The Paper Lanterns', albumName: 'Tidewater' });

describe('loadLibrary', () => {
  test('loads songs with their album dates, albums and playlists', async () => {
    const related = { ...song, relationships: { albums: albums } };
    const { api, requests } = fakeApi({
      '/v1/me/library/songs': { data: [related], meta: { total: 1 } },
      '/v1/me/library/albums': albums,
      '/v1/me/library/playlists': playlists,
    });
    const progress: string[] = [];
    const library = await loadLibrary(api, { onProgress: ({ loaded, total }) => progress.push(`${loaded}/${total}`) });
    expect(library.songs[0]).toMatchObject({ title: 'Glass Harbour', dateAdded: '2025-01-02', libraryAlbumId: 'l.1' });
    expect(library.albums).toHaveLength(1);
    expect(library.playlists[0]).toMatchObject({ title: 'Mine', canEdit: true });
    expect(progress.at(-1)).toBe('1/1');
    expect(requests.find(({ path }) => path.endsWith('/songs'))?.parameters).toMatchObject({ include: 'albums' });
  });

  test('still works, with dates, if Apple will not include the albums', async () => {
    const { api } = fakeApi({
      '/v1/me/library/songs': ({ include }: { include?: string }) =>
        include ? apiError(400, 'REQUEST_ERROR') : { data: [song], meta: { total: 1 } },
      '/v1/me/library/albums': albums,
      '/v1/me/library/playlists': playlists,
    });
    const library = await loadLibrary(api);
    expect(library.songs[0]).toMatchObject({ dateAdded: '2025-01-02', libraryAlbumId: 'l.1' });
  });

  test('an empty library is not an error', async () => {
    const { api } = fakeApi({});
    expect(await loadLibrary(api)).toEqual({ songs: [], albums: [], playlists: [] });
  });

  test('does not try twice when the sign-in has expired', async () => {
    const denied = apiError(403, 'ACCESS_DENIED');
    const { api, requests } = fakeApi({
      '/v1/me/library/songs': denied,
      '/v1/me/library/albums': denied,
      '/v1/me/library/playlists': denied,
    });
    await expect(loadLibrary(api)).rejects.toMatchObject({ code: 'sign-in-expired' });
    expect(requests.filter(({ path }) => path.endsWith('/songs'))).toHaveLength(1);
  });
});

describe('Apple Music playlists', () => {
  test('creates one with songs from the library and the catalogue', async () => {
    const { api, requests } = fakeApi({
      'POST /v1/me/library/playlists': { data: [resource('library-playlists', 'p.9', { name: 'Evening', canEdit: true })] },
    });
    const songs = [track('a', { id: 'i.1' }), track('b', { id: '42', source: 'catalog' })];
    expect(await createApplePlaylist(api, 'Evening', songs)).toMatchObject({ id: 'p.9', title: 'Evening', canEdit: true });
    expect(requests[0]?.body).toEqual({
      attributes: { name: 'Evening' },
      relationships: { tracks: { data: [{ id: 'i.1', type: 'library-songs' }, { id: '42', type: 'songs' }] } },
    });
  });

  test('adds songs in batches', async () => {
    const { api, requests } = fakeApi({ 'POST /v1/me/library/playlists/p.1/tracks': null });
    await addToApplePlaylist(api, 'p.1', Array.from({ length: 230 }, (_, index) => track(String(index))));
    expect(requests.map(({ body }) => (body as { data: unknown[] }).data.length)).toEqual([100, 100, 30]);
  });
});
