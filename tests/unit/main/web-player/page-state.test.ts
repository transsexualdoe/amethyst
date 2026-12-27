import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { commandScript, parsePageState, READ_PAGE } from '../../../../src/main/web-player/page-state';

const song = {
  id: '1440857781',
  type: 'song',
  playbackType: 3,
  attributes: {
    name: 'Gridlines',
    artistName: 'Neon Cartography',
    albumName: 'Night Maps',
    albumArtistName: 'Neon Cartography',
    durationInMillis: 201_000,
    genreNames: ['Electronic', 'Music'],
    trackNumber: 3,
    url: 'https://music.apple.com/us/album/gridlines/1?i=2',
    artwork: { url: 'https://is1-ssl.mzstatic.com/image/thumb/a/{w}x{h}bb.jpg', width: 3000, height: 3000, bgColor: '10131f' },
  },
};

/** A page with a player like Apple's, as far as Amethyst looks at it. */
function page(music: object | null, media: object[] = []) {
  const calls: unknown[][] = [];
  const record = (name: string) => (...values: unknown[]) => void calls.push([name, ...values]);
  const instance = music && {
    playbackState: 2,
    currentPlaybackTime: 12,
    currentPlaybackDuration: 201,
    volume: 0.5,
    shuffleMode: 0,
    repeatMode: 0,
    play: record('play'),
    pause: record('pause'),
    skipToNextItem: record('next'),
    skipToPreviousItem: record('previous'),
    seekToTime: record('seek'),
    ...music,
  };
  const context = {
    ...(instance && { MusicKit: { getInstance: () => instance } }),
    document: { querySelectorAll: () => media },
  };
  const run = (script: string): unknown => runInNewContext(script, context);
  return { calls, instance, run, read: () => parsePageState(structuredClone(JSON.parse(JSON.stringify(run(READ_PAGE)))), 5_000) };
}

describe('reading Apple’s page', () => {
  test('describes the song that is playing', () => {
    expect(page({ nowPlayingItem: song }).read()).toEqual({
      status: 'playing',
      isPreview: false,
      seconds: 12,
      durationMs: 201_000,
      volume: 0.5,
      shuffle: false,
      repeat: 'off',
      capturedAt: 5_000,
      track: {
        id: '1440857781',
        source: 'catalog',
        catalogId: '1440857781',
        title: 'Gridlines',
        artist: 'Neon Cartography',
        album: 'Night Maps',
        albumArtist: 'Neon Cartography',
        genre: 'Electronic',
        durationMs: 201_000,
        trackNumber: 3,
        explicit: false,
        url: 'https://music.apple.com/us/album/gridlines/1?i=2',
        artwork: { url: 'https://is1-ssl.mzstatic.com/image/thumb/a/{w}x{h}bb.jpg', width: 3000, height: 3000, bgColor: '10131f' },
      },
    });
  });

  test('takes the exact time from the sound itself, because the player rounds it', () => {
    const sound = { currentTime: 12.34, muted: false };
    expect(page({ nowPlayingItem: song }, [sound]).read()?.seconds).toBe(12.34);
    // An element that is somewhere else entirely belongs to something else.
    expect(page({ nowPlayingItem: song }, [{ currentTime: 80, muted: false }]).read()?.seconds).toBe(12);
  });

  test('knows previews, live radio and songs from the library', () => {
    expect(page({ nowPlayingItem: { ...song, playbackType: 1 } }).read()?.isPreview).toBe(true);
    const station = { id: 'ra.1', type: 'radioStation', attributes: { name: 'Nightline', isLive: true } };
    expect(page({ nowPlayingItem: station, currentPlaybackDuration: 0 }).read()).toMatchObject({
      durationMs: 0,
      track: { title: 'Nightline', artist: '', live: true },
    });
    const owned = { ...song, id: 'i.abc', attributes: { ...song.attributes, playParams: { catalogId: '99' } } };
    expect(page({ nowPlayingItem: owned }).read()?.track).toMatchObject({ id: 'i.abc', source: 'library', catalogId: '99' });
  });

  test.each([
    [2, 'playing'],
    [3, 'paused'],
    [1, 'loading'],
    [8, 'loading'],
    [9, 'loading'],
    [4, 'paused'],
    [77, 'paused'],
  ])('player state %i means %s', (playbackState, status) => {
    expect(page({ nowPlayingItem: song, playbackState }).read()?.status).toBe(status);
  });

  test('reports the volume, shuffle and repeat of the page, and sees a muted sound', () => {
    expect(page({ volume: 0.25, shuffleMode: 1, repeatMode: 2 }).read()).toMatchObject({
      track: null,
      volume: 0.25,
      shuffle: true,
      repeat: 'all',
    });
    expect(page({ nowPlayingItem: song }, [{ currentTime: 12.1, muted: true }]).read()?.volume).toBe(0);
  });

  test('says nothing about a page without a player', () => {
    expect(page(null).read()).toBeNull();
  });
});

describe('not trusting Apple’s page', () => {
  const read = (attributes: object, more: object = {}) =>
    page({ nowPlayingItem: { ...song, ...more, attributes: { ...song.attributes, ...attributes } } }).read()?.track;

  test('keeps only links to Apple’s own music and picture servers', () => {
    expect(read({ url: 'https://example.com/album' })).not.toHaveProperty('url');
    expect(read({ url: 'javascript:alert(1)' })).not.toHaveProperty('url');
    expect(read({ artwork: { url: 'https://example.com/{w}x{h}.jpg' } })).not.toHaveProperty('artwork');
    expect(read({ artwork: { url: 'http://is1-ssl.mzstatic.com/a.jpg' } })).not.toHaveProperty('artwork');
    expect(read({ artwork: { url: 'https://mzstatic.com.example.com/a.jpg' } })).not.toHaveProperty('artwork');
  });

  test('cuts endless texts and ignores values of the wrong kind', () => {
    expect(read({ name: 'x'.repeat(9_000) })?.title).toHaveLength(500);
    expect(read({ name: 7, artistName: null, albumName: {}, trackNumber: 'three', genreNames: 'Pop' })).toMatchObject({
      title: 'Unknown Song',
      artist: 'Unknown Artist',
      album: '',
    });
    expect(read({}, { id: 'y'.repeat(400) })).toBeNull();
    expect(read({}, { id: 5 })).toBeNull();
  });

  test('ignores numbers that make no sense', () => {
    expect(page({ nowPlayingItem: song, volume: 40, currentPlaybackTime: -3, currentPlaybackDuration: 'long' }).read()).toMatchObject({
      volume: 1,
      seconds: 0,
      durationMs: 201_000,
    });
    expect(parsePageState('hello', 0)).toBeNull();
    expect(parsePageState({ state: 'playing' }, 0)).toBeNull();
  });
});

test('tells the page what to do', () => {
  const { run, calls, instance } = page({ nowPlayingItem: song });
  for (const type of ['play', 'pause', 'next', 'previous'] as const) run(commandScript({ type }));
  run(commandScript({ type: 'seek', seconds: 42.5 }));
  expect(calls).toEqual([['play'], ['pause'], ['next'], ['previous'], ['seek', 42.5]]);
  run(commandScript({ type: 'volume', level: 0.3 }));
  run(commandScript({ type: 'shuffle', isOn: true }));
  run(commandScript({ type: 'repeat', mode: 'one' }));
  expect(instance).toMatchObject({ volume: 0.3, shuffleMode: 1, repeatMode: 1 });
  // A page that is still loading has no player to command.
  expect(() => page(null).run(commandScript({ type: 'play' }))).not.toThrow();
});
