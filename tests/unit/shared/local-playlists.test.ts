import { describe, expect, test } from 'vitest';
import {
  addTracks,
  createPlaylist,
  deletePlaylist,
  removeTracksAt,
  renamePlaylist,
  uniquePlaylistName,
  type LocalPlaylist,
} from '@shared/local-playlists';
import type { Track } from '@shared/track';

const song = (id: string): Track => ({
  id,
  source: 'catalog',
  title: `Song ${id}`,
  artist: 'Artist',
  album: 'Album',
  durationMs: 1000,
  explicit: false,
  playParams: { id, kind: 'song' },
});
const T0 = '2026-12-01T00:00:00.000Z';
const T1 = '2026-12-02T00:00:00.000Z';
const start: LocalPlaylist[] = createPlaylist([], { id: 'p1', name: 'Mix', tracks: ['a', 'b', 'a', 'c'].map(song), now: T0 });
const ids = (playlists: LocalPlaylist[]) => playlists[0]?.tracks.map((track) => track.id).join('');

describe('local playlists', () => {
  test('creates a playlist with its first songs', () => {
    expect(start).toEqual([
      { id: 'p1', name: 'Mix', description: '', createdAt: T0, updatedAt: T0, tracks: ['a', 'b', 'a', 'c'].map(song) },
    ]);
  });

  test('appends songs and records the change', () => {
    const next = addTracks(start, 'p1', [song('d')], T1);
    expect(ids(next)).toBe('abacd');
    expect(next[0]?.updatedAt).toBe(T1);
    expect(ids(start)).toBe('abac');
  });

  test('removes only the chosen copy when a song appears twice', () => {
    expect(ids(removeTracksAt(start, 'p1', [2], T1))).toBe('abc');
  });

  test('removes several rows by their original positions', () => {
    expect(ids(removeTracksAt(start, 'p1', [0, 3], T1))).toBe('ba');
  });

  test('renames, trims, and ignores a blank name', () => {
    expect(renamePlaylist(start, 'p1', '  Evening  ', T1)[0]?.name).toBe('Evening');
    expect(renamePlaylist(start, 'p1', '   ', T1)[0]?.name).toBe('Mix');
  });

  test('deletes by ID and leaves the others', () => {
    const two = createPlaylist(start, { id: 'p2', name: 'Other', now: T1 });
    expect(deletePlaylist(two, 'p1').map((playlist) => playlist.id)).toEqual(['p2']);
  });

  test('numbers a new name that is already taken, ignoring case', () => {
    expect(uniquePlaylistName('New Playlist', [])).toBe('New Playlist');
    expect(uniquePlaylistName('New Playlist', ['new playlist', 'New Playlist 2'])).toBe('New Playlist 3');
  });
});
