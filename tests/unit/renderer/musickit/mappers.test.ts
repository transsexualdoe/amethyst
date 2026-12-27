import { describe, expect, test } from 'vitest';
import type { Track } from '@shared/track';
import {
  artworkUrl,
  collectionFromResource,
  mediaItemResource,
  trackFromMediaItem,
  trackFromResource,
  tracksFromResources,
} from '@/musickit/mappers';

const artwork = { url: 'https://is1-ssl.mzstatic.com/image/thumb/a/{w}x{h}bb.{f}', width: 3000, height: 3000, bgColor: '1a2b3c' };

const catalogSong = {
  id: '900100',
  type: 'songs',
  attributes: {
    name: 'Glass Harbour',
    artistName: 'The Paper Lanterns',
    albumName: 'Tidewater',
    durationInMillis: 201_500,
    genreNames: ['Alternative', 'Music'],
    trackNumber: 3,
    discNumber: 1,
    releaseDate: '2024-05-17',
    contentRating: 'explicit',
    artwork,
    playParams: { id: '900100', kind: 'song' },
    previews: [{ url: 'https://audio-ssl.itunes.apple.com/p.m4a' }],
    url: 'https://music.apple.com/us/album/x/1?i=900100',
  },
};

const librarySong = {
  id: 'i.abc',
  type: 'library-songs',
  attributes: {
    name: 'Lamplight',
    artistName: 'Ines Okafor',
    albumName: 'Small Hours',
    durationInMillis: 180_000,
    genreNames: ['Soul'],
    playParams: { id: 'i.abc', kind: 'song', isLibrary: true, reporting: true, catalogId: '900200' },
  },
  relationships: {
    albums: { data: [{ id: 'l.xyz', type: 'library-albums', attributes: { dateAdded: '2025-02-03T10:00:00Z' } }] },
  },
};

describe('trackFromResource', () => {
  test('reads a catalogue song', () => {
    expect(trackFromResource(catalogSong)).toEqual({
      id: '900100',
      source: 'catalog',
      catalogId: '900100',
      title: 'Glass Harbour',
      artist: 'The Paper Lanterns',
      album: 'Tidewater',
      genre: 'Alternative',
      durationMs: 201_500,
      trackNumber: 3,
      discNumber: 1,
      releaseDate: '2024-05-17',
      artwork,
      explicit: true,
      playParams: { id: '900100', kind: 'song' },
      previewUrl: 'https://audio-ssl.itunes.apple.com/p.m4a',
      url: 'https://music.apple.com/us/album/x/1?i=900100',
    });
  });

  test('takes the date added and album of a library song from its album', () => {
    expect(trackFromResource(librarySong)).toMatchObject({
      source: 'library',
      catalogId: '900200',
      dateAdded: '2025-02-03T10:00:00Z',
      libraryAlbumId: 'l.xyz',
    });
  });

  test('copes with a song that has almost no details', () => {
    expect(trackFromResource({ id: 'i.1', type: 'library-songs' })).toEqual({
      id: 'i.1',
      source: 'library',
      title: 'Unknown Song',
      artist: 'Unknown Artist',
      album: '',
      durationMs: 0,
      explicit: false,
    });
  });
});

test('tracksFromResources leaves out music videos', () => {
  const video = { id: '5', type: 'music-videos', attributes: { name: 'Video' } };
  expect(tracksFromResources([catalogSong, video, librarySong]).map((track) => track.id)).toEqual(['900100', 'i.abc']);
});

describe('mediaItemResource', () => {
  test('rebuilds what MusicKit needs, so a cached song plays without a request', () => {
    const track = trackFromResource(librarySong);
    expect(mediaItemResource(track)).toMatchObject({
      id: 'i.abc',
      type: 'library-songs',
      attributes: {
        name: 'Lamplight',
        artistName: 'Ines Okafor',
        albumName: 'Small Hours',
        durationInMillis: 180_000,
        playParams: { id: 'i.abc', kind: 'song', isLibrary: true, reporting: true, catalogId: '900200' },
      },
    });
  });

  test('gives each queue entry its own copy, because MusicKit deletes data from failed ones', () => {
    const track = trackFromResource(catalogSong);
    const resource = mediaItemResource(track);
    delete resource.attributes['playParams'];
    delete resource.attributes['previews'];
    expect(track.playParams).toBeDefined();
    expect(mediaItemResource(track).attributes['playParams']).toBeDefined();
  });

  test('survives a round trip through MusicKit', () => {
    const track = trackFromResource(catalogSong);
    const { genre: _genre, trackNumber: _number, discNumber: _disc, releaseDate: _date, ...expected } = track;
    expect(trackFromMediaItem(mediaItemResource(track))).toMatchObject(expected satisfies Partial<Track>);
  });
});

describe('artworkUrl', () => {
  test('fills in the size and format', () => {
    expect(artworkUrl(artwork, 300)).toBe('https://is1-ssl.mzstatic.com/image/thumb/a/300x300bb.jpg');
  });

  test('never asks for more pixels than exist', () => {
    expect(artworkUrl({ ...artwork, width: 200, height: 200 }, 600)).toContain('200x200');
  });

  test('keeps a finished address as it is, and copes with no artwork', () => {
    expect(artworkUrl({ url: 'https://blobstore.apple.com/a/image?sig=1' }, 300)).toBe(
      'https://blobstore.apple.com/a/image?sig=1',
    );
    expect(artworkUrl(undefined, 300)).toBeUndefined();
  });
});

describe('collectionFromResource', () => {
  test('reads albums from the catalogue and the library', () => {
    expect(
      collectionFromResource({
        id: '700',
        type: 'albums',
        attributes: {
          name: 'Tidewater',
          artistName: 'The Paper Lanterns',
          trackCount: 11,
          releaseDate: '2024-05-17',
          genreNames: ['Alternative'],
          artwork,
          url: 'https://music.apple.com/us/album/700',
        },
      }),
    ).toEqual({
      kind: 'album',
      source: 'catalog',
      id: '700',
      title: 'Tidewater',
      artist: 'The Paper Lanterns',
      trackCount: 11,
      releaseDate: '2024-05-17',
      genre: 'Alternative',
      explicit: false,
      artwork,
      url: 'https://music.apple.com/us/album/700',
    });
    expect(
      collectionFromResource({ id: 'l.1', type: 'library-albums', attributes: { name: 'X', dateAdded: '2025-01-01' } }),
    ).toMatchObject({ kind: 'album', source: 'library', id: 'l.1', dateAdded: '2025-01-01' });
  });

  test('knows whether Apple lets this playlist be edited', () => {
    const own = { id: 'p.1', type: 'library-playlists', attributes: { name: 'Mine', canEdit: true } };
    expect(collectionFromResource(own)).toMatchObject({ kind: 'playlist', source: 'library', canEdit: true });
    const editorial = {
      id: 'pl.1',
      type: 'playlists',
      attributes: { name: 'Fresh', curatorName: 'Apple Music', description: { standard: 'New <b>songs</b> &amp; more' } },
    };
    expect(collectionFromResource(editorial)).toMatchObject({
      kind: 'playlist',
      source: 'catalog',
      canEdit: false,
      curator: 'Apple Music',
      description: 'New songs & more',
    });
  });

  test('reads artists and live stations', () => {
    expect(collectionFromResource({ id: '3', type: 'artists', attributes: { name: 'Ines Okafor' } })).toMatchObject({
      kind: 'artist',
      title: 'Ines Okafor',
    });
    expect(
      collectionFromResource({
        id: 'ra.1',
        type: 'stations',
        attributes: {
          name: 'Harbour Radio',
          isLive: true,
          editorialNotes: { short: 'All day' },
          playParams: { id: 'ra.1', kind: 'radioStation', format: 'stream' },
        },
      }),
    ).toMatchObject({ kind: 'station', title: 'Harbour Radio', live: true, subtitle: 'All day' });
  });

  test('skips what this app does not play', () => {
    expect(collectionFromResource({ id: '9', type: 'music-videos', attributes: { name: 'Video' } })).toBeNull();
    expect(collectionFromResource({ id: '9', type: 'activities' })).toBeNull();
  });
});
