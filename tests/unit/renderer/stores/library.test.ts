import 'fake-indexeddb/auto';
import { describe, expect, test, vi } from 'vitest';
import { openCache } from '@/lib/cache';
import { musicError } from '@/musickit/errors';
import type { Library } from '@/musickit/library';
import { createLibraryStore } from '@/stores/library';
import { track } from '../../../support/tracks';

const library = (...titles: string[]): Library => ({ songs: titles.map((title) => track(title)), albums: [], playlists: [] });
let databases = 0;
const newCache = () => openCache(`library-test-${(databases += 1)}`);
const songs = (store: ReturnType<typeof createLibraryStore>) => store.getState().songs.map(({ title }) => title);

describe('library store', () => {
  test('shows the saved library at once, then the fresh one', async () => {
    const cache = newCache();
    await createLibraryStore({ cache, load: async () => library('old') }).getState().open();

    let finish: (value: Library) => void = () => undefined;
    const store = createLibraryStore({ cache, load: () => new Promise((resolve) => (finish = resolve)) });
    const opening = store.getState().open();
    await vi.waitFor(() => expect(songs(store)).toEqual(['old']));
    expect(store.getState().status).toBe('ready');
    finish(library('old', 'new'));
    await opening;
    expect(songs(store)).toEqual(['old', 'new']);
  });

  test('keeps showing the saved library when refreshing fails', async () => {
    const cache = newCache();
    await createLibraryStore({ cache, load: async () => library('old') }).getState().open();
    const store = createLibraryStore({ cache, load: () => Promise.reject(musicError('offline')) });
    await store.getState().open();
    expect(songs(store)).toEqual(['old']);
    expect(store.getState()).toMatchObject({ status: 'ready', error: { code: 'offline' } });
  });

  test('says so when there is nothing to show', async () => {
    const store = createLibraryStore({ cache: newCache(), load: () => Promise.reject(musicError('offline')) });
    await store.getState().open();
    expect(store.getState()).toMatchObject({ status: 'failed', error: { code: 'offline' } });
  });

  test('loads once when asked twice', async () => {
    const load = vi.fn(async () => library('one'));
    const store = createLibraryStore({ cache: newCache(), load });
    await Promise.all([store.getState().refresh(), store.getState().refresh()]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  test('forgets everything on signing out, even while a refresh is running', async () => {
    const cache = newCache();
    let finish: (value: Library) => void = () => undefined;
    const store = createLibraryStore({ cache, load: () => new Promise((resolve) => (finish = resolve)) });
    const refreshing = store.getState().refresh();
    await store.getState().forget();
    finish(library('private'));
    await refreshing;
    expect(store.getState()).toMatchObject({ status: 'empty', songs: [] });
    expect(await cache.get('library')).toBeUndefined();
  });

  describe('with files from this PC', () => {
    const files = [track('mine', { source: 'file', libraryAlbumId: 'file-album:1' })];
    const albums = (store: ReturnType<typeof createLibraryStore>) => store.getState().albums.map(({ id }) => id);

    test('shows them without an Apple account', () => {
      const store = createLibraryStore({ cache: newCache(), load: async () => library() });
      store.getState().showFiles(files);
      expect(songs(store)).toEqual(['mine']);
      expect(albums(store)).toEqual(['file-album:1']);
      expect(store.getState().status).toBe('empty');
      store.getState().showFiles([]);
      expect(songs(store)).toEqual([]);
    });

    test('keeps both beside each other, and saves only what is Apple’s', async () => {
      const cache = newCache();
      const store = createLibraryStore({ cache, load: async () => library('theirs') });
      store.getState().showFiles(files);
      await store.getState().open();
      expect(songs(store)).toEqual(['theirs', 'mine']);
      expect((await cache.get<Library>('library'))?.songs).toHaveLength(1);
      await store.getState().refresh();
      expect(songs(store)).toEqual(['theirs', 'mine']);
      await store.getState().forget();
      expect(songs(store)).toEqual(['mine']);
      expect(albums(store)).toEqual(['file-album:1']);
    });
  });

  test('works without storage, for example when the disk is full', async () => {
    const broken = {
      get: () => Promise.reject(new Error('no storage')),
      set: () => Promise.reject(new Error('no storage')),
      clear: () => Promise.reject(new Error('no storage')),
    };
    const store = createLibraryStore({ cache: broken, load: async () => library('one') });
    await store.getState().open();
    expect(songs(store)).toEqual(['one']);
    await store.getState().forget();
    expect(songs(store)).toEqual([]);
  });
});
