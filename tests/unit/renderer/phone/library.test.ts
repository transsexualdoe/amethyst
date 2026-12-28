import { expect, it } from 'vitest';
import type { PhoneTrack } from '@shared/phone';
import { collections, search } from '../../../../src/renderer/phone/library';

const tracks: PhoneTrack[] = [
  { id: 'a', title: 'Rain', artist: 'Fall', album: 'Sky', albumId: '1', trackNumber: 2, durationMs: 2000 },
  { id: 'b', title: 'Mist', artist: 'Haze', album: 'Sky', albumId: '1', trackNumber: 1, durationMs: 3000 },
  { id: 'c', title: 'Dust', artist: 'Fall', album: 'Sky', albumId: '2', durationMs: 8000 },
];
const playlists = [{ id: '1', name: 'Weather', trackIds: ['b', 'a', 'b'], leftOut: 1 }];
const mixes = [{ id: 'on-repeat', name: 'On Repeat', description: 'Lately', trackIds: ['c', 'gone', 'a'] }];

it('distinguishes albums by ID and orders songs by track number', () => {
  const albums = collections({ tracks, playlists, mixes }, 'Albums');
  expect(albums).toHaveLength(2);
  expect(albums[0]?.tracks.map(song => song.id)).toEqual(['b', 'a']);
  expect(albums[0]?.artist).toBe('Various Artists');
});

it('keeps duplicates and omissions when browsing a playlist', () => {
  const [mix] = collections({ tracks, playlists, mixes }, 'Playlists');
  expect(mix?.tracks.map(song => song.id)).toEqual(['b', 'a', 'b']);
  expect(mix?.leftOut).toBe(1);
});

it('finds songs by artist, title or album and groups by artist', () => {
  const artists = collections({ tracks, playlists, mixes }, 'Artists');
  expect(artists.find(group => group.name === 'Fall')?.tracks).toHaveLength(2);
  expect(search(tracks, ' HAZE ')).toEqual([tracks[1]]);
  expect(search(tracks, 'dust')).toEqual([tracks[2]]);
  expect(search(tracks, 'Sky')).toHaveLength(3);
});

it('shows mixes in the order of the PC, with the reason for each', () => {
  const [mix] = collections({ tracks, playlists, mixes }, 'Mixes');
  expect(mix).toMatchObject({ name: 'On Repeat', description: 'Lately' });
  expect(mix?.tracks.map(song => song.id)).toEqual(['c', 'a']);
});
