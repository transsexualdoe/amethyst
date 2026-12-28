import type { Track } from '@shared/track';
import { expect, test } from 'vitest';
import { phoneLibrary } from '../../../../src/main/phone/library';

const song: Track = {
  id: 'file:abc', source: 'file', title: 'The Shore', artist: 'June', album: 'Home', explicit: false,
  libraryAlbumId: 'file-album:abc', albumArtist: 'June', discNumber: 1, trackNumber: 2,
  durationMs: 234_000, dateAdded: '2026-03-13T00:00:00Z',
  artwork: { url: 'amethyst-files://cover/abc?v=123&size={w}' },
  playParams: { file: 'amethyst-files://song/abc', path: 'C:\\private\\song.mp3' },
};

test('shares only playable files and display fields, with phone cover addresses', () => {
  const url = 'https://is1-ssl.mzstatic.com/image/{w}x{h}bb.jpg';
  const second = { ...song, id: 'file:def', artwork: { url } };
  const apple = { ...song, id: '123', source: 'catalog' } as const;
  const library = phoneLibrary([song, second, apple], [{
    id: 'road', name: 'Road', description: 'C:\\private', createdAt: '', updatedAt: '',
    tracks: [song, apple, { ...song, id: 'file:gone' }],
  }], [{ id: 'on-repeat', title: 'On Repeat', description: 'Lately', tracks: [second, song] }]);
  expect(library.tracks).toHaveLength(2);
  expect(library.tracks[0]).toEqual({
    id: 'abc', title: 'The Shore', artist: 'June', album: 'Home', albumId: 'file-album:abc',
    albumArtist: 'June', discNumber: 1, trackNumber: 2, durationMs: 234_000,
    dateAdded: song.dateAdded, cover: '/cover/abc?v=123&size={w}',
  });
  expect(library.tracks[1]?.cover).toBe(url);
  expect(library.playlists).toEqual([{ id: 'road', name: 'Road', trackIds: ['abc'], leftOut: 2 }]);
  expect(library.mixes).toEqual([{ id: 'on-repeat', name: 'On Repeat', description: 'Lately', trackIds: ['def', 'abc'] }]);
  expect(JSON.stringify(library)).not.toMatch(/amethyst-files|\\/);
});

test('does not forward local artwork paths, non-library IDs or extra cover parameters', () => {
  const tracks = [
    { ...song, artwork: { url: 'file:///C:/private/cover.jpg' } },
    { ...song, id: 'file:xyz', artwork: { url: 'amethyst-files://cover/xyz?v=1&path=C:/private' } },
    { ...song, id: 'file:C:\\private\\song.mp3' },
  ];
  const result = phoneLibrary(tracks, [], []);
  expect(result.tracks.map(({ id }) => id)).toEqual(['abc', 'xyz']);
  expect(JSON.stringify(result)).not.toContain('private');
});
