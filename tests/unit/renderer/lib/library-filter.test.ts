import { describe, expect, test } from 'vitest';
import { browseColumns, filterTracks, matchesText, narrowSelection } from '@/lib/library-filter';
import { titles, track } from '../../../support/tracks';

const library = [
  track('one', { genre: 'Jazz', artist: 'Ines Okafor', album: 'Small Hours' }),
  track('two', { genre: 'Jazz', artist: 'Ines Okafor', album: 'Afterglow' }),
  track('three', { genre: 'Rock', artist: 'The Beacons', album: 'Tide' }),
  track('four', { genre: 'Rock', artist: 'Guest', albumArtist: 'The Beacons', album: 'Tide' }),
  track('five', { artist: 'Åsa Lind', album: 'Tide' }),
];
const everything = { genre: null, artist: null, album: null };

describe('browseColumns', () => {
  test('lists every genre, artist and album, ignoring articles in the order', () => {
    const columns = browseColumns(library, everything);
    expect(columns.genres.map(({ value, count }) => `${value} ${count}`)).toEqual(['Jazz 2', 'Rock 2', 'Unknown 1']);
    expect(columns.artists.map(({ value }) => value)).toEqual(['Åsa Lind', 'The Beacons', 'Ines Okafor']);
    expect(columns.albums.map(({ value }) => value)).toEqual(['Afterglow', 'Small Hours', 'Tide']);
  });

  test('narrows each column by the ones before it', () => {
    const columns = browseColumns(library, { genre: 'Rock', artist: null, album: null });
    expect(columns.genres).toHaveLength(3);
    expect(columns.artists.map(({ value }) => value)).toEqual(['The Beacons']);
    expect(columns.albums.map(({ value, count }) => `${value} ${count}`)).toEqual(['Tide 2']);
  });
});

describe('narrowSelection', () => {
  test('drops choices that no longer exist after an earlier column changes', () => {
    const chosen = { genre: 'Jazz', artist: 'The Beacons', album: 'Tide' };
    expect(narrowSelection(library, chosen)).toEqual({ genre: 'Jazz', artist: null, album: null });
  });

  test('keeps choices that still make sense', () => {
    const chosen = { genre: 'Rock', artist: 'The Beacons', album: 'Tide' };
    expect(narrowSelection(library, chosen)).toEqual(chosen);
  });
});

describe('filterTracks', () => {
  test('combines the columns with the text filter', () => {
    expect(titles(filterTracks(library, { ...everything, album: 'Tide' }, ''))).toBe('three four five');
    expect(titles(filterTracks(library, { ...everything, album: 'Tide' }, 'beacons'))).toBe('three four');
  });

  test('finds songs without a genre under “Unknown”', () => {
    expect(titles(filterTracks(library, { ...everything, genre: 'Unknown' }, ''))).toBe('five');
  });
});

describe('matchesText', () => {
  const song = track('Glass Harbour', { artist: 'Åsa Lind', album: 'Déjà Vu' });

  test.each(['glass', 'HARB', 'asa', 'deja vu', 'lind glass', '  '])('“%s” matches', (text) => {
    expect(matchesText(song, text)).toBe(true);
  });

  test.each(['glas harbor', 'lind stone'])('“%s” does not match', (text) => {
    expect(matchesText(song, text)).toBe(false);
  });
});
