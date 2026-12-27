import { expect, test } from 'vitest';
import { albumsWith, artistsIn, songsOnAlbum } from '@/lib/library-views';
import type { Album } from '@/musickit/collections';
import { track } from '../../../support/tracks';

const album = (id: string, title: string): Album => ({
  kind: 'album',
  source: 'library',
  id,
  title,
  artist: 'The Beacons',
  explicit: false,
});

test('lists the albums that hold any of the given songs, each once', () => {
  const albums = [album('l.1', 'Tidewater'), album('l.2', 'Night Ferry'), album('l.3', 'Unheard')];
  const songs = [
    track('One', { libraryAlbumId: 'l.2' }),
    track('Two', { libraryAlbumId: 'l.1' }),
    track('Three', { libraryAlbumId: 'l.1' }),
    track('A single without an album'),
  ];
  expect(albumsWith(songs, albums).map(({ title }) => title)).toEqual(['Tidewater', 'Night Ferry']);
});

test('groups songs by the artist of their album, in alphabetical order', () => {
  const songs = [
    track('Solo', { artist: 'The Beacons' }),
    track('Duet', { artist: 'The Beacons & Ada Quill', albumArtist: 'The Beacons' }),
    track('Harbour', { artist: 'Ada Quill' }),
  ];
  expect(artistsIn(songs).map(({ name, songs: list }) => [name, list.length])).toEqual([
    ['Ada Quill', 1],
    ['The Beacons', 2],
  ]);
});

test('lists the songs of one album in the order of its discs', () => {
  const on = (title: string, discNumber: number, trackNumber: number, libraryAlbumId = 'l.1') =>
    track(title, { discNumber, trackNumber, libraryAlbumId });
  const songs = [on('Coda', 2, 1), on('Second', 1, 2), on('Elsewhere', 1, 1, 'l.2'), on('First', 1, 1)];
  expect(songsOnAlbum(songs, 'l.1').map(({ title }) => title)).toEqual(['First', 'Second', 'Coda']);
});
