import type { Track } from '../track';
import { DAY, fading, type Habits, type HeardSong, type ListeningBasis, readHabits, type Taste } from './habits';
import { pick, type Weigh } from './pick';

/** A playlist that Amethyst made from what the listener plays. */
export interface Mix {
  id: string;
  title: string;
  /** Says why these songs are in it. */
  description: string;
  tracks: Track[];
}

/** Fewer songs do not make a playlist. */
const MIN_SONGS = 5;
const SIZE = 40;
const LATELY = 30 * DAY;
const LONG_AGO = 60 * DAY;
const TOP_ARTISTS = 8;
const TOP_GENRES = 3;

const PARTS_OF_DAY = [
  { name: 'Mornings', from: 5, to: 12 },
  { name: 'Afternoons', from: 12, to: 17 },
  { name: 'Evenings', from: 17, to: 22 },
  { name: 'Nights', from: 22, to: 5 },
] as const;

/** Makes every mix that there is enough to go on for. */
export function makeMixes(library: readonly Track[], basis: ListeningBasis): Mix[] {
  const habits = readHabits(library, basis);
  // Without a single play there are no habits yet.
  if (habits.songs.every(({ total }) => total === 0)) return [];
  const { now } = basis;
  const choose = chooser(now);
  return [
    onRepeat(habits, now),
    thisTimeOfDay(habits, now, choose),
    topArtists(habits, choose),
    unplayed(habits, choose),
    ...genreMixes(habits, choose),
    rediscover(habits, now, choose),
    favourites(habits),
  ].filter(({ tracks }) => tracks.length >= MIN_SONGS);
}

type Choose = (songs: readonly HeardSong[], mix: string, perArtist: number, weigh: Weigh<HeardSong>) => Track[];

/** Picks by chance, differently for every mix and every day. */
function chooser(now: Date): Choose {
  const today = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  return (songs, mix, perArtist, weigh) =>
    pick(songs, {
      seed: `${today}:${mix}`,
      size: SIZE,
      perArtist,
      keyOf: ({ key }) => key,
      // Songs without an artist do not belong together.
      artistOf: ({ artist, key }) => artist || key,
      weigh,
    }).map(({ track }) => track);
}

/** The songs with the highest rank, best first. */
function ranked(songs: readonly HeardSong[], rank: Weigh<HeardSong>): Track[] {
  return songs
    .map((song) => ({ song, value: rank(song) }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value || b.song.liking - a.song.liking)
    .slice(0, SIZE)
    .map(({ song }) => song.track);
}

function onRepeat({ songs }: Habits, now: Date): Mix {
  const rank = ({ plays }: HeardSong) => {
    const ages = plays.map((play) => now.getTime() - play).filter((age) => age <= LATELY);
    return ages.length < 2 ? 0 : ages.reduce((sum, age) => sum + fading(age, LATELY / 3), 0);
  };
  return { id: 'on-repeat', title: 'On Repeat', description: 'What you played most lately', tracks: ranked(songs, rank) };
}

function favourites({ songs }: Habits): Mix {
  return {
    id: 'favourites',
    title: 'Your Favourites',
    description: 'Your most played songs of all time',
    tracks: ranked(songs, ({ total }) => (total < 2 ? 0 : total)),
  };
}

function thisTimeOfDay({ songs }: Habits, now: Date, choose: Choose): Mix {
  const part = partOfDay(now);
  const weigh = ({ plays }: HeardSong) => {
    const count = plays.filter((play) => partOfDay(new Date(play)) === part).length;
    // Songs that belong to this time of day come before those that are played all day.
    return count === 0 ? 0 : count * (count / plays.length);
  };
  return {
    id: 'time-of-day',
    title: `Your ${part.name}`,
    description: 'What you usually play at this time of day',
    tracks: choose(songs, `time-of-day:${part.name}`, 8, unlessDisliked(weigh)),
  };
}

function partOfDay(date: Date): (typeof PARTS_OF_DAY)[number] {
  const hour = date.getHours();
  // The night is the only part that goes past midnight.
  return PARTS_OF_DAY.find(({ from, to }) => hour >= from && hour < to) ?? PARTS_OF_DAY[3];
}

function topArtists({ songs, artists }: Habits, choose: Choose): Mix {
  const top = artists.favourites.slice(0, TOP_ARTISTS);
  const ids = new Set(top.map(({ id }) => id));
  return {
    id: 'top-artists',
    title: 'Your Top Artists',
    description: listNames(top.map(({ name }) => name)),
    tracks: choose(songs, 'top-artists', 8, unlessDisliked((song) => (ids.has(song.artist) ? familiarity(song) : 0))),
  };
}

function unplayed({ songs, artists, genres }: Habits, choose: Choose): Mix {
  return {
    id: 'unplayed',
    title: 'Unplayed for You',
    description: 'Songs you have not played yet, close to what you like',
    tracks: choose(songs, 'unplayed', 5, ({ total, skips, artist, genre }) =>
      // The artist says more about a song than its genre.
      total + skips > 0 ? 0 : likingOf(artist, artists) + 0.3 * likingOf(genre, genres),
    ),
  };
}

function genreMixes({ songs, artists, genres }: Habits, choose: Choose): Mix[] {
  return genres.favourites.slice(0, TOP_GENRES).map(({ id, name }) => ({
    id: `genre:${id}`,
    title: `${name} Mix`,
    description: `Songs you love and songs to get to know in ${name}`,
    tracks: choose(songs, `genre:${id}`, 6, unlessDisliked((song) =>
      song.genre === id ? familiarity(song) + (artists.liking.has(song.artist) ? 0.5 : 0) : 0,
    )),
  }));
}

function rediscover({ songs, since }: Habits, now: Date, choose: Choose): Mix {
  const isForgotten = ({ total, plays }: HeardSong) => {
    // A song without a date was last played before dates were kept, whenever that was.
    const last = plays.at(-1) ?? since;
    return total >= 3 && last !== null && now.getTime() - last >= LONG_AGO;
  };
  return {
    id: 'rediscover',
    title: 'Rediscover',
    description: 'Songs you used to love and have not played for a while',
    tracks: choose(songs, 'rediscover', 8, unlessDisliked((song) => (isForgotten(song) ? song.total : 0))),
  };
}

/** How much an artist or genre is liked, from 0 to 1 for the favourite. */
function likingOf(id: string, { liking, highest }: Taste): number {
  return highest > 0 ? (liking.get(id) ?? 0) / highest : 0;
}

/** Prefers what is liked, but leaves room for the rest. */
function familiarity({ liking }: HeardSong): number {
  return 0.3 + Math.min(liking, 3);
}

/** Leaves out songs that are skipped again and again. */
function unlessDisliked(weigh: Weigh<HeardSong>): Weigh<HeardSong> {
  return (song) => (song.skips >= 3 && song.skips > song.total ? 0 : weigh(song));
}

/** `Gull`, `Gull and Lark`, or `Gull, Lark, Heron and more`. */
function listNames(names: readonly string[]): string {
  if (names.length > 3) return `${names.slice(0, 3).join(', ')} and more`;
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
