import { expect, test } from 'vitest';
import { fileAlbums } from '@/files/file-albums';
import { track } from '../../../support/tracks';

const file = (title: string, overrides: Parameters<typeof track>[1]) => track(title, { source: 'file', ...overrides });

test('puts the songs of files together as albums', () => {
  const albums = fileAlbums([
    file('1', { album: 'Hits', artist: 'A', libraryAlbumId: 'file-album:1', dateAdded: '2026-01-01' }),
    file('2', {
      album: 'Hits',
      artist: 'A',
      libraryAlbumId: 'file-album:1',
      genre: 'Pop',
      releaseDate: '2001',
      dateAdded: '2026-02-01',
      artwork: { url: 'amethyst-files://cover/2' },
    }),
    file('3', { album: 'Mix', artist: 'A', libraryAlbumId: 'file-album:2' }),
    file('4', { album: 'Mix', artist: 'B', libraryAlbumId: 'file-album:2' }),
    file('5', { album: 'Owned', artist: 'B', albumArtist: 'C', libraryAlbumId: 'file-album:3' }),
    file('6', { album: '' }),
  ]);
  expect(albums).toEqual([
    {
      kind: 'album',
      id: 'file-album:1',
      source: 'library',
      title: 'Hits',
      artist: 'A',
      genre: 'Pop',
      releaseDate: '2001',
      dateAdded: '2026-02-01',
      artwork: { url: 'amethyst-files://cover/2' },
      trackCount: 2,
      explicit: false,
    },
    expect.objectContaining({ title: 'Mix', artist: 'Various Artists' }),
    expect.objectContaining({ title: 'Owned', artist: 'C' }),
  ]);
});
