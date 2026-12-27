import { describe, expect, test, vi } from 'vitest';
import type { LocalPlaylist } from '@shared/local-playlists';
import type { Playlist } from '@/musickit/collections';
import { createPlaylistsStore } from '@/stores/playlists';
import { titles, track } from '../../../support/tracks';

function open(initial: LocalPlaylist[] = []) {
  const saved: LocalPlaylist[][] = [];
  const apple = {
    create: vi.fn(
      async (name: string): Promise<Playlist> => ({ kind: 'playlist', source: 'library', id: 'p.9', title: name, canEdit: true }),
    ),
    add: vi.fn(async () => undefined),
  };
  const store = createPlaylistsStore({ initial, save: async (list) => void saved.push(list), apple });
  return { store, saved, apple, actions: store.getState() };
}

describe('playlists store', () => {
  test('creates, renames, fills, trims and deletes a playlist on this PC', async () => {
    const { store, saved, actions } = open();
    const target = await actions.create({ name: 'Evening', place: 'local', tracks: [track('a'), track('b'), track('a')] });
    const current = () => store.getState().local.find(({ id }) => id === target.id);
    actions.rename(target.id, 'Late Evening');
    await actions.addTo(target, [track('c')]);
    actions.removeAt(target.id, [2]);
    expect(current()?.name).toBe('Late Evening');
    expect(titles(current()!.tracks)).toBe('a b c');
    actions.remove(target.id);
    expect(store.getState().local).toEqual([]);
    await vi.waitFor(() => expect(saved.at(-1)).toEqual([]));
  });

  test('gives a second playlist with the same name a number', async () => {
    const { store, actions } = open();
    await actions.create({ name: 'Mix', place: 'local' });
    await actions.create({ name: 'Mix', place: 'local' });
    expect(store.getState().local.map(({ name }) => name)).toEqual(['Mix', 'Mix 2']);
  });

  test('uses Apple Music for playlists that belong there', async () => {
    const { store, apple, actions } = open();
    const target = await actions.create({ name: 'Shared', place: 'library', tracks: [track('a')] });
    expect(target).toEqual({ source: 'library', id: 'p.9' });
    expect(store.getState().local).toEqual([]);
    await actions.addTo(target, [track('b')]);
    expect(apple.add).toHaveBeenCalledWith('p.9', [expect.objectContaining({ title: 'b' })]);
  });

  test('tells open pages that an Apple Music playlist has changed', async () => {
    const { store, actions } = open();
    const before = store.getState().revision;
    await actions.addTo({ source: 'library', id: 'p.1' }, [track('b')]);
    expect(store.getState().revision).toBeGreaterThan(before);
  });
});

test('keeps the details of files in playlists up to date', async () => {
  const mine = track('mine', { source: 'file', artist: 'Unknown Artist' });
  const { store, saved, actions } = open();
  await actions.create({ name: 'Mix', place: 'local', tracks: [mine, track('theirs')] });
  const count = saved.length;
  actions.updateFiles([{ ...mine }]);
  expect(saved).toHaveLength(count);
  actions.updateFiles([{ ...mine, artist: 'Found' }]);
  expect(store.getState().local[0]!.tracks.map(({ artist }) => artist)).toEqual(['Found', 'Artist']);
  expect(saved).toHaveLength(count + 1);
});
