import type { Track } from './track';

/**
 * A playlist kept on this computer. Apple's API cannot rename or delete a
 * playlist, or take songs out of one, so fully editable playlists live here.
 */
export interface LocalPlaylist {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  tracks: Track[];
}

export interface NewPlaylist {
  id: string;
  name: string;
  description?: string;
  tracks?: Track[];
  /** ISO timestamp. */
  now: string;
}

export function createPlaylist(playlists: LocalPlaylist[], playlist: NewPlaylist): LocalPlaylist[] {
  const { id, name, description = '', tracks = [], now } = playlist;
  return [...playlists, { id, name: name.trim(), description, createdAt: now, updatedAt: now, tracks: [...tracks] }];
}

export function renamePlaylist(playlists: LocalPlaylist[], id: string, name: string, now: string): LocalPlaylist[] {
  const trimmed = name.trim();
  if (!trimmed) return playlists;
  return update(playlists, id, (playlist) => ({ ...playlist, name: trimmed, updatedAt: now }));
}

export function deletePlaylist(playlists: LocalPlaylist[], id: string): LocalPlaylist[] {
  return playlists.filter((playlist) => playlist.id !== id);
}

export function addTracks(playlists: LocalPlaylist[], id: string, tracks: Track[], now: string): LocalPlaylist[] {
  return update(playlists, id, (playlist) => ({
    ...playlist,
    tracks: [...playlist.tracks, ...tracks],
    updatedAt: now,
  }));
}

/** Removes rows by position, because one song can appear more than once. */
export function removeTracksAt(
  playlists: LocalPlaylist[],
  id: string,
  positions: number[],
  now: string,
): LocalPlaylist[] {
  const removed = new Set(positions);
  return update(playlists, id, (playlist) => ({
    ...playlist,
    tracks: playlist.tracks.filter((_track, index) => !removed.has(index)),
    updatedAt: now,
  }));
}

/** “New Playlist”, then “New Playlist 2”, “New Playlist 3” and so on. */
export function uniquePlaylistName(base: string, taken: string[]): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  let number = 2;
  while (used.has(`${base} ${number}`.toLowerCase())) number += 1;
  return `${base} ${number}`;
}

function update(
  playlists: LocalPlaylist[],
  id: string,
  change: (playlist: LocalPlaylist) => LocalPlaylist,
): LocalPlaylist[] {
  return playlists.map((playlist) => (playlist.id === id ? change(playlist) : playlist));
}
