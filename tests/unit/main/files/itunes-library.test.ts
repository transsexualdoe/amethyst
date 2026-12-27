import { describe, expect, test } from 'vitest';
import { LibraryIndex, type LibrarySong, parseItunesLibrary } from '../../../../src/main/files/itunes-library';
import { track } from '../../../support/tracks';

const FILE = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple Computer//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>Date</key><date>2026-12-27T01:46:04Z</date>
	<key>Tracks</key>
	<dict>
		<key>10</key>
		<dict>
			<key>Track ID</key><integer>10</integer>
			<key>Name</key><string>Salt &#38; Glass &lt;Demo&#x3E;</string>
			<key>Artist</key><string>Paper Lanterns</string>
			<key>Album Artist</key><string>Paper Lanterns</string>
			<key>Album</key><string>Tidewater</string>
			<key>Genre</key><string>Alternative</string>
			<key>Total Time</key><integer>181603</integer>
			<key>Disc Number</key><integer>1</integer>
			<key>Track Number</key><integer>4</integer>
			<key>Year</key><integer>2014</integer>
			<key>Date Added</key><date>2020-06-26T08:10:36Z</date>
			<key>Apple Music</key><true/>
		</dict>
		<key>12</key>
		<dict>
			<key>Name</key><string>Bare</string>
			<key>Total Time</key><integer>1000</integer>
			<key>Date Added</key><date>2021-01-01T00:00:00Z</date>
		</dict>
		<key>14</key>
		<dict><key>Track ID</key><integer>14</integer></dict>
	</dict>
	<key>Playlists</key>
	<array>
		<dict>
			<key>Name</key><string>Not a song</string>
			<key>Playlist Items</key><array><dict><key>Track ID</key><integer>10</integer></dict></array>
		</dict>
	</array>
</dict>
</plist>`;

describe('reading the file', () => {
  test('takes the songs, and leaves out playlists', () => {
    expect(parseItunesLibrary(FILE)).toEqual([
      {
        title: 'Salt & Glass <Demo>',
        artist: 'Paper Lanterns',
        albumArtist: 'Paper Lanterns',
        album: 'Tidewater',
        genre: 'Alternative',
        durationMs: 181_603,
        discNumber: 1,
        trackNumber: 4,
        releaseDate: '2014',
        dateAdded: '2020-06-26T08:10:36.000Z',
      },
      { title: 'Bare', durationMs: 1_000, dateAdded: '2021-01-01T00:00:00.000Z' },
    ]);
  });

  test('refuses other files', () => {
    expect(() => parseItunesLibrary('<html></html>')).toThrow();
    expect(() => parseItunesLibrary('<plist version="1.0"><dict></dict></plist>')).toThrow();
  });
});

describe('finding a file in it', () => {
  const song = (title: string, overrides: Partial<LibrarySong> = {}): LibrarySong => ({
    title,
    artist: 'Paper Lanterns',
    album: 'Tidewater',
    durationMs: 200_000,
    dateAdded: '2020-06-26T08:10:36.000Z',
    ...overrides,
  });
  /** A download without tags. */
  const find = (songs: LibrarySong[], name: string, durationMs = 200_000) =>
    new LibraryIndex(songs).find(track(name, { artist: 'Unknown Artist', album: '', durationMs }), `D:\\Music\\${name}.m4a`);

  test('knows a song by its artist, title and length', () => {
    const found = find([song('Glass Harbour')], 'gull - Paper Lanterns - Glass Harbour [2082129306]', 200_900);
    expect(found).toEqual({
      dateAdded: '2020-06-26T08:10:36.000Z',
      details: { title: 'Glass Harbour', artist: 'Paper Lanterns', album: 'Tidewater' },
    });
  });

  test('knows it by title and length when the name does not tell the artist', () => {
    expect(find([song('Glass Harbour')], 'gull - Glass Harbour [2082129306]', 200_050)?.details.artist).toBe('Paper Lanterns');
    expect(find([song('Glass Harbour')], 'gull - Glass Harbour [2082129306]', 212_000)).toBeNull();
  });

  test('another recording by the same artist gives the date, but not the album', () => {
    expect(find([song('Glass Harbour')], 'Paper Lanterns - Glass Harbour', 220_000)).toEqual({
      dateAdded: '2020-06-26T08:10:36.000Z',
      details: { title: 'Glass Harbour', artist: 'Paper Lanterns' },
    });
  });

  test('a remix is not the original', () => {
    expect(find([song('Glass Harbour')], 'Paper Lanterns - Glass Harbour (Gull Remix)', 260_000)).toBeNull();
    // What the uploader wrote in brackets does not matter when the length is the same.
    expect(find([song('Glass Harbour')], 'Paper Lanterns - Glass Harbour [+gull]', 200_100)?.details.album).toBe('Tidewater');
  });

  test('chooses the copy whose length is closest', () => {
    const songs = [
      song('Glass Harbour', { durationMs: 240_000, album: 'Live' }),
      song('Glass Harbour', { durationMs: 200_300 }),
      song('Glass Harbour', { durationMs: 202_000, album: 'Best Of' }),
    ];
    expect(find(songs, 'Paper Lanterns - Glass Harbour')?.details.album).toBe('Tidewater');
  });

  test('goes by the tags where there are some', () => {
    const tagged = track('Glass Harbour', { artist: 'Paper Lanterns' });
    expect(new LibraryIndex([song('Glass Harbour')]).find(tagged, 'D:\\Music\\x1.mp3')?.dateAdded).toBe(
      '2020-06-26T08:10:36.000Z',
    );
  });

  test('finds songs whose name in the library holds the artist too', () => {
    const upload = song('LUMO, Gull - Monster (Official Music Video)', { artist: undefined, album: undefined });
    expect(find([upload], 'LUMO - Monster', 200_010)).toEqual({ dateAdded: '2020-06-26T08:10:36.000Z', details: {} });
  });

  test('finds the title anywhere in the name when the length is the same', () => {
    const songs = [song('Glass Harbour (Ultra Slowed)'), song('Tide', { artist: 'The Gulls', durationMs: 100_000 })];
    for (const name of [
      'gull - Paper Lanterns glass harbour ultra slowed',
      'gull - Glass Harbour - Paper Lanterns x Someone',
      'upload - 04 GLASS HARBOUR!! by_ paper lanterns [prod. gull]',
      'gull - my glass harbour cover',
    ]) {
      expect(find(songs, name, 200_046)?.details.title, name).toBe('Glass Harbour (Ultra Slowed)');
    }
    // Not when only the length fits, and one word alone says too little.
    expect(find(songs, 'gull - Stained Glass', 200_000)).toBeNull();
    expect(find(songs, 'gull - Slow Tide Rising', 100_000)).toBeNull();
    expect(find(songs, 'gull - The Gulls Tide Rising', 100_000)?.details.title).toBe('Tide');
  });

  test('prefers the song whose artist is named to one that is a little closer', () => {
    const songs = [song('Glass Harbour', { artist: 'Someone', durationMs: 200_000 }), song('Glass Harbour', { durationMs: 200_400 })];
    expect(find(songs, 'Paper Lanterns - Glass Harbour')?.details.artist).toBe('Paper Lanterns');
  });

  test('does not know a file without a length', () => {
    expect(find([song('Glass Harbour')], 'gull - Glass Harbour', 0)).toBeNull();
  });
});
