import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { Track } from '@shared/track';
import { type Candidate, findDetails, isIncomplete, searchTerm, withDetails } from '../../../../src/main/files/details';
import { track } from '../../../support/tracks';

const PATH = join('C:', 'Music', 'song.mp3');
const file = (overrides: Partial<Track> = {}): Track =>
  track('Glass Harbour', { source: 'file', artist: 'Unknown Artist', album: '', durationMs: 200_000, ...overrides });
const named = (name: string, overrides: Partial<Track> = {}) =>
  [file({ title: name, ...overrides }), join('C:', 'Music', `${name}.mp3`)] as const;
const hit = (overrides: Partial<Candidate> = {}): Candidate => ({
  title: 'Glass Harbour',
  artist: 'The Paper Lanterns',
  album: 'Tidewater',
  genre: 'Alternative',
  durationMs: 200_400,
  trackNumber: 4,
  discNumber: 1,
  releaseDate: '2014-03-01',
  artworkUrl: 'https://is1-ssl.mzstatic.com/a/{w}x{h}bb.jpg',
  ...overrides,
});

describe('what to ask for', () => {
  test.each([
    ['01 - Glass Harbour', 'Glass Harbour'],
    ['03. Glass Harbour', 'Glass Harbour'],
    ['1-04 Glass Harbour', 'Glass Harbour'],
    ['Glass_Harbour (Official Video) [HD]', 'Glass Harbour'],
    ['Glass Harbour [dQw4w9WgXcQ]', 'Glass Harbour'],
    ['The Paper Lanterns - Glass Harbour', 'The Paper Lanterns Glass Harbour'],
    ['The Paper Lanterns - Tidewater - 04 - Glass Harbour', 'The Paper Lanterns Glass Harbour'],
    ['99 Problems', '99 Problems'],
    ['Glass Harbour (Live)', 'Glass Harbour (Live)'],
  ])('reads “%s”', (name, term) => expect(searchTerm(...named(name))).toBe(term));

  test('uses the tags there are', () => {
    expect(searchTerm(file({ artist: 'Lanterns' }), PATH)).toBe('Lanterns Glass Harbour');
    expect(searchTerm(file({ album: 'Tidewater' }), PATH)).toBe('Glass Harbour Tidewater');
  });

  test('leaves complete and unreadable songs alone', () => {
    const complete = { artist: 'A', album: 'B', genre: 'C', releaseDate: '2001', artwork: { url: 'x' } };
    expect(isIncomplete(file(complete))).toBe(false);
    for (const key of ['genre', 'releaseDate', 'artwork'] as const) {
      const { [key]: _gone, ...rest } = file(complete);
      expect(isIncomplete(rest)).toBe(true);
    }
    expect(isIncomplete(file({ ...complete, artist: 'unknown artist' }))).toBe(true);
    expect(isIncomplete(file({ ...complete, album: '<Unknown>' }))).toBe(true);
    expect(isIncomplete(file({ durationMs: 0 }))).toBe(false);
  });
});

describe('finding the artist', () => {
  const artistOf = (song: readonly [Track, string], hits: Candidate[]) => findDetails(...song, hits)?.artist;

  test('takes a well-known song of the same title and length', () => {
    expect(artistOf([file(), PATH], [hit()])).toBe('The Paper Lanterns');
    const cover = hit({ artist: 'Someone Else', durationMs: 231_000 });
    expect(artistOf([file(), PATH], [cover, hit()])).toBe('The Paper Lanterns');
  });

  test('would rather not know than guess', () => {
    expect(findDetails(file(), PATH, [])).toBeNull();
    expect(artistOf([file(), PATH], [hit({ durationMs: 215_000 })])).toBeUndefined();
    expect(artistOf([file(), PATH], [hit({ title: 'Glass Harbour (Live)' })])).toBeUndefined();
    expect(artistOf([file(), PATH], [hit({ title: 'Harbour' })])).toBeUndefined();
    // With many songs of one title, one of the lesser known fits by chance.
    const others = ['A', 'B', 'C'].map((artist) => hit({ artist, durationMs: 100_000 }));
    expect(artistOf([file(), PATH], [...others, hit()])).toBeUndefined();
  });

  test('believes the file name once the catalogue agrees, in either order', () => {
    const live = hit({ durationMs: 260_000 });
    expect(artistOf(named('Paper Lanterns - Glass Harbour'), [live])).toBe('The Paper Lanterns');
    expect(artistOf(named('Glass Harbour - The Paper Lanterns'), [live])).toBe('The Paper Lanterns');
    expect(artistOf(named('Marlow Reed - Glass Harbour'), [hit({ durationMs: 260_000 })])).toBeUndefined();
    expect(findDetails(...named('The Paper Lanterns - Glass Harbour'), [hit()])).toMatchObject({
      title: 'Glass Harbour',
      artist: 'The Paper Lanterns',
    });
  });

  test('is helped by the album and by the names of folders', () => {
    const others = ['A', 'B', 'C'].map((artist) => hit({ artist, durationMs: 100_000 }));
    expect(artistOf([file({ album: 'Tidewater (Deluxe Edition)' }), PATH], [...others, hit()])).toBe('The Paper Lanterns');
    const inFolder = join('C:', 'Music', 'The Paper Lanterns', 'Misc', 'x.mp3');
    expect(artistOf([file(), inFolder], [...others, hit()])).toBe('The Paper Lanterns');
  });
});

describe('filling in', () => {
  test('adds what is missing and changes nothing that is there', () => {
    const song = file({ artist: 'Paper Lanterns', genre: 'Shoegaze', title: 'glass harbour' });
    const details = findDetails(song, PATH, [hit()])!;
    expect(details).toEqual({
      album: 'Tidewater',
      trackNumber: 4,
      discNumber: 1,
      releaseDate: '2014-03-01',
      artworkUrl: 'https://is1-ssl.mzstatic.com/a/{w}x{h}bb.jpg',
    });
    const filled = withDetails(song, details, PATH);
    expect(filled).toMatchObject({
      id: song.id,
      title: 'glass harbour',
      artist: 'Paper Lanterns',
      genre: 'Shoegaze',
      album: 'Tidewater',
      artwork: { url: 'https://is1-ssl.mzstatic.com/a/{w}x{h}bb.jpg' },
    });
    expect(filled.libraryAlbumId).toMatch(/^file-album:/);
  });

  test('takes a cover only from the same album', () => {
    const song = file({ artist: 'The Paper Lanterns', album: 'Rare Songs' });
    const details = findDetails(song, PATH, [hit()])!;
    expect(details).not.toHaveProperty('artworkUrl');
    expect(details).not.toHaveProperty('trackNumber');
    const better = findDetails({ ...song, album: 'Tidewater - EP' }, PATH, [hit({ album: 'Best Of' }), hit()])!;
    expect(better.artworkUrl).toBeDefined();
    expect(better).not.toHaveProperty('album');
  });

  test('puts songs of one found album together', () => {
    const ids = ['One', 'Two'].map(
      (title) => withDetails(file({ title }), findDetails(file({ title }), PATH, [hit({ title })])!, join('C:', title, 'a.mp3')).libraryAlbumId,
    );
    expect(ids[0]).toBeDefined();
    expect(ids[0]).toBe(ids[1]);
  });
});
