/**
 * An invented music catalogue in the format of Apple's API. Every artist,
 * album and song here is made up, and the covers are drawn by code.
 */

interface AlbumSeed {
  title: string;
  artist: string;
  genre: string;
  year: number;
  songs: string[];
  colors: [string, string, string];
}

const SEEDS: AlbumSeed[] = [
  {
    title: 'Tidewater',
    artist: 'The Beacons',
    genre: 'Alternative',
    year: 2024,
    songs: ['Paper Lanterns', 'Slow Harbour', 'Every Other Window', 'Saltlight', 'The Long Way Round', 'Undertow', 'Postcards from the Pier', 'Ferry Lights'],
    colors: ['#1b2a6b', '#e85d75', '#f6c177'],
  },
  {
    title: 'Glass Orchard',
    artist: 'Ada Quill',
    genre: 'Folk',
    year: 2023,
    songs: ['Harbour', 'Orchard in Winter', 'Copper Kettle', 'Small Hours', 'Letters to June', 'Wren', 'What the River Kept'],
    colors: ['#0f3d3e', '#7fb77e', '#f7f6dc'],
  },
  {
    title: 'Neon Cartography',
    artist: 'Juniper Static',
    genre: 'Electronic',
    year: 2025,
    songs: ['Gridlines', 'Violet Hour', 'Mapmaker', 'Afterimage', 'Signal Garden', 'Terminal Bloom', 'Night Bus to Nowhere', 'Low Orbit', 'Pulse Width'],
    colors: ['#2b0a57', '#a855f7', '#22d3ee'],
  },
  {
    title: 'Blue Hour Sessions',
    artist: 'Marlow & Finch',
    genre: 'Jazz',
    year: 2019,
    songs: ['Half Past Never', 'The Umbrella Waltz', 'Smoke and Mirrors', 'Corner Table', 'Finch’s Lament', 'Rain Check'],
    colors: ['#0b1f3a', '#3a6ea5', '#d9b26f'],
  },
  {
    title: 'Soft Machines',
    artist: 'Vera Lumen',
    genre: 'Pop',
    year: 2025,
    songs: ['Goldfish', 'Say It Slowly', 'Satellite Heart', 'Overnight', 'Cherry Static', 'Two Left Shoes', 'Halogen', 'Kind of Blue Sky'],
    colors: ['#ff5d8f', '#ffc2d1', '#7a1e4e'],
  },
  {
    title: 'Cathedral of Leaves',
    artist: 'Low Tide Choir',
    genre: 'Classical',
    year: 2021,
    songs: ['I. Canopy', 'II. First Rain', 'III. Moss and Stone', 'IV. Evensong', 'V. The Clearing'],
    colors: ['#16302b', '#694873', '#8bb174'],
  },
  {
    title: 'Paper Observatory',
    artist: 'Oriel',
    genre: 'Ambient',
    year: 2022,
    songs: ['Aperture', 'Slow Comet', 'Dust Motes', 'Perihelion', 'The Quiet Dome', 'Zodiacal'],
    colors: ['#0d1b2a', '#415a77', '#e0e1dd'],
  },
  {
    title: 'Night Ferry',
    artist: 'The Beacons',
    genre: 'Alternative',
    year: 2021,
    songs: ['Departure', 'Strangers on Deck', 'Lighthouse Keeper', 'Cold Coffee', 'Knots', 'Engine Room', 'Landfall'],
    colors: ['#101820', '#f2aa4c', '#3b5d7a'],
  },
  {
    title: 'Sugar & Voltage',
    artist: 'Sable Coast',
    genre: 'Soul',
    year: 2024,
    songs: ['Velvet Rope', 'Honey in the Wires', 'Good Trouble', 'Sunday Shoes', 'Call Me Back', 'Slow Burner', 'Magnolia'],
    colors: ['#5c1a1b', '#e26d5c', '#ffe1a8'],
  },
  {
    title: 'Field Notes',
    artist: 'Ada Quill',
    genre: 'Folk',
    year: 2020,
    songs: ['Hedgerow', 'The Surveyor', 'Bramble Tea', 'Milk and Iron', 'Lantern Parade'],
    colors: ['#6b705c', '#cb997e', '#ffe8d6'],
  },
  {
    title: 'Parallax',
    artist: 'Juniper Static',
    genre: 'Electronic',
    year: 2022,
    songs: ['Doppler', 'Lens Flare', 'Vanishing Point', 'Stereo Sun', 'Blue Shift', 'Focal Length'],
    colors: ['#03071e', '#dc2f02', '#ffba08'],
  },
  {
    title: 'Tender Arithmetic',
    artist: 'Vera Lumen',
    genre: 'Pop',
    year: 2022,
    songs: ['Count to Ten', 'Remainder', 'Long Division', 'Carry the One', 'Zero Sum', 'Fractions of You'],
    colors: ['#3a0ca3', '#f72585', '#4cc9f0'],
  },
];

export interface ApiResource {
  id: string;
  type: string;
  attributes: Record<string, unknown>;
  relationships?: Record<string, { data: ApiResource[] }>;
  views?: Record<string, { attributes: { title: string }; data: ApiResource[] }>;
}

export interface World {
  songs: ApiResource[];
  albums: ApiResource[];
  artists: ApiResource[];
  playlists: ApiResource[];
  stations: ApiResource[];
  librarySongs: ApiResource[];
  libraryAlbums: ApiResource[];
  libraryPlaylists: ApiResource[];
  /** The songs of every playlist, by its ID. */
  playlistSongs: Map<string, ApiResource[]>;
}

const IMAGES = 'https://is1-ssl.mzstatic.com/image/thumb/amethyst-tests';
export const PREVIEWS = 'https://audio-ssl.itunes.apple.com/amethyst-tests';

const artwork = (name: string, bgColor: string) => ({
  url: `${IMAGES}/${name}/{w}x{h}bb.jpg`,
  width: 3000,
  height: 3000,
  bgColor: bgColor.slice(1),
});

const GENRES = [...new Set(SEEDS.map(({ genre }) => genre))];
export const genres = GENRES.map((name, index) => ({ id: String(index + 10), type: 'genres', attributes: { name } }));

export interface WorldOptions {
  /** Makes the library larger, by repeating the albums under other names. */
  copies?: number;
  /**
   * Library songs from Apple have no previews. Playing them takes a licence,
   * which no test can get, so tests that play from the library ask for some.
   */
  hasLibraryPreviews?: boolean;
}

export function createWorld({ copies = 1, hasLibraryPreviews = false }: WorldOptions = {}): World {
  const world: World = {
    songs: [],
    albums: [],
    artists: [],
    playlists: [],
    stations: [],
    librarySongs: [],
    libraryAlbums: [],
    libraryPlaylists: [],
    playlistSongs: new Map(),
  };

  const artistNames = [...new Set(SEEDS.map(({ artist }) => artist))];
  world.artists = artistNames.map((name, index) => {
    const seed = SEEDS.find(({ artist }) => artist === name)!;
    return {
      id: `90${index + 1}`,
      type: 'artists',
      attributes: {
        name,
        genreNames: [seed.genre],
        url: `https://music.apple.com/us/artist/90${index + 1}`,
        artwork: artwork(`artist-${SEEDS.indexOf(seed)}`, seed.colors[0]),
      },
    };
  });

  for (let copy = 0; copy < copies; copy += 1) {
    SEEDS.forEach((seed, seedIndex) => {
      const number = copy * SEEDS.length + seedIndex + 1;
      const albumTitle = copy === 0 ? seed.title : `${seed.title}, Vol. ${copy + 1}`;
      const albumId = String(5_000_000 + number);
      const releaseDate = `${seed.year}-0${(seedIndex % 9) + 1}-14`;
      const cover = artwork(`album-${seedIndex}`, seed.colors[0]);
      const libraryAlbum: ApiResource = {
        id: `l.${number}`,
        type: 'library-albums',
        attributes: {
          name: albumTitle,
          artistName: seed.artist,
          artwork: cover,
          genreNames: [seed.genre],
          trackCount: seed.songs.length,
          releaseDate,
          dateAdded: new Date(Date.UTC(2026, 0, 5) - number * 3 * 86_400_000).toISOString(),
          playParams: { id: `l.${number}`, kind: 'album', isLibrary: true },
        },
      };

      const songs = seed.songs.map((name, index): ApiResource => {
        const id = String(1_000_000 + number * 100 + index);
        return {
          id,
          type: 'songs',
          attributes: {
            name,
            artistName: seed.artist,
            albumName: albumTitle,
            durationInMillis: 150_000 + ((number * 37 + index * 61) % 140) * 1_000,
            genreNames: [seed.genre, 'Music'],
            trackNumber: index + 1,
            discNumber: 1,
            releaseDate,
            artwork: cover,
            playParams: { id, kind: 'song' },
            previews: [{ url: `${PREVIEWS}/${id}.m4a` }],
            url: `https://music.apple.com/us/album/${albumId}?i=${id}`,
            hasLyrics: true,
            ...(index === 4 && { contentRating: 'explicit' }),
          },
        };
      });

      const librarySongs = songs.map((song): ApiResource => {
        const { previews, url: _url, ...attributes } = song.attributes;
        return {
          id: `i.${song.id}`,
          type: 'library-songs',
          attributes: {
            ...attributes,
            ...(hasLibraryPreviews && { previews }),
            genreNames: [seed.genre],
            playParams: { id: `i.${song.id}`, kind: 'song', isLibrary: true, catalogId: song.id },
          },
          relationships: { albums: { data: [libraryAlbum] } },
        };
      });

      world.librarySongs.push(...librarySongs);
      world.libraryAlbums.push(libraryAlbum);
      if (copy > 0) return;
      world.songs.push(...songs);
      world.albums.push({
        id: albumId,
        type: 'albums',
        attributes: {
          name: albumTitle,
          artistName: seed.artist,
          artwork: cover,
          genreNames: [seed.genre, 'Music'],
          trackCount: songs.length,
          releaseDate,
          url: `https://music.apple.com/us/album/${albumId}`,
          playParams: { id: albumId, kind: 'album' },
          editorialNotes: {
            standard: `${seed.artist} recorded <i>${albumTitle}</i> over one long season, and it shows: patient, warm, and in no hurry to explain itself.`,
          },
        },
        relationships: {
          tracks: { data: songs },
          artists: { data: [world.artists[artistNames.indexOf(seed.artist)]!] },
        },
      });
    });
  }

  addPlaylists(world);
  addStations(world);
  return world;
}

function addPlaylists(world: World): void {
  const curated = ['Morning, Slowly', 'Late Train Home', 'Purple Hour', 'Deep Focus', 'Kitchen Disco', 'New in Folk'];
  curated.forEach((name, index) => {
    const id = `pl.${index + 1}`;
    world.playlists.push({
      id,
      type: 'playlists',
      attributes: {
        name,
        curatorName: 'Amethyst Test Editors',
        description: { standard: 'A little of everything, in a careful order.' },
        artwork: artwork(`playlist-${index}`, '#2b0a57'),
        url: `https://music.apple.com/us/playlist/${id}`,
        playParams: { id, kind: 'playlist' },
      },
    });
    world.playlistSongs.set(id, world.songs.filter((_song, position) => position % (index + 3) === index % 3));
  });

  const own = [
    { id: 'p.1', name: 'Sunday Cleaning', canEdit: true },
    { id: 'p.2', name: 'Shared with Me', canEdit: false },
  ];
  for (const { id, name, canEdit } of own) {
    world.libraryPlaylists.push({
      id,
      type: 'library-playlists',
      attributes: { name, canEdit, playParams: { id, kind: 'playlist', isLibrary: true } },
    });
    world.playlistSongs.set(id, world.librarySongs.filter((_song, position) => position % 9 === 0).slice(0, 8));
  }
}

function addStations(world: World): void {
  const live = ['Amethyst 1', 'Amethyst Hits', 'Amethyst Country'];
  live.forEach((name, index) => {
    const id = `ra.live${index + 1}`;
    world.stations.push({
      id,
      type: 'stations',
      attributes: {
        name,
        isLive: true,
        editorialNotes: { short: 'The new music that matters.' },
        artwork: artwork(`station-${index}`, '#2b0a57'),
        playParams: { id, kind: 'radioStation', format: 'stream', stationHash: 'x', mediaType: 0 },
        url: `https://music.apple.com/us/station/${id}`,
      },
    });
  });
  GENRES.forEach((name, index) => {
    const id = `ra.${index + 1}`;
    world.stations.push({
      id,
      type: 'stations',
      attributes: {
        name: `${name} Station`,
        isLive: false,
        artwork: artwork(`station-${index + 3}`, '#2b0a57'),
        playParams: { id, kind: 'radioStation', format: 'tracks', stationHash: 'x', mediaType: 0 },
        url: `https://music.apple.com/us/station/${id}`,
      },
    });
  });
}

/** Draws a cover: a gradient with a few large shapes, different for every name. */
export function drawCover(name: string): string {
  const number = Number(/\d+$/.exec(name)?.[0] ?? 0);
  const seed = SEEDS[number % SEEDS.length]!;
  const [dark, bright, light] = name.startsWith('playlist') || name.startsWith('station') ? rotate(seed.colors) : seed.colors;
  const shapes = [
    `<circle cx="210" cy="330" r="190" fill="${bright}"/><circle cx="430" cy="210" r="120" fill="${light}" opacity=".85"/>`,
    `<path d="M0 420 Q150 280 300 400 T600 360 V600 H0Z" fill="${bright}"/><path d="M0 500 Q160 380 320 480 T600 460 V600 H0Z" fill="${light}" opacity=".8"/>`,
    Array.from({ length: 7 }, (_, index) => `<rect x="${60 + index * 72}" y="${120 + ((index * 97) % 220)}" width="44" height="${180 + ((index * 53) % 200)}" rx="22" fill="${index % 2 ? bright : light}"/>`).join(''),
    `<circle cx="300" cy="300" r="230" fill="none" stroke="${bright}" stroke-width="46"/><circle cx="300" cy="300" r="140" fill="none" stroke="${light}" stroke-width="30"/><circle cx="300" cy="300" r="56" fill="${bright}"/>`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${dark}"/><stop offset="1" stop-color="${bright}" stop-opacity=".55"/></linearGradient></defs><rect width="600" height="600" fill="${dark}"/><rect width="600" height="600" fill="url(#g)"/>${shapes[number % shapes.length]}</svg>`;
}

function rotate([a, b, c]: [string, string, string]): [string, string, string] {
  return [a, c, b];
}

/** A quiet sine tone in a WAV file, standing in for a song preview. */
export function createTone(seconds: number, frequency = 220): Buffer {
  const rate = 8_000;
  const samples = Math.round(seconds * rate);
  const file = Buffer.alloc(44 + samples);
  file.write('RIFF', 0);
  file.writeUInt32LE(36 + samples, 4);
  file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16);
  file.writeUInt16LE(1, 20);
  file.writeUInt16LE(1, 22);
  file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate, 28);
  file.writeUInt16LE(1, 32);
  file.writeUInt16LE(8, 34);
  file.write('data', 36);
  file.writeUInt32LE(samples, 40);
  for (let index = 0; index < samples; index += 1) {
    file[44 + index] = 128 + Math.round(20 * Math.sin((2 * Math.PI * frequency * index) / rate));
  }
  return file;
}
