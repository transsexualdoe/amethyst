/** How strongly a song is wanted; 0 leaves it out. */
export type Weigh<T> = (item: T) => number;

interface PickOptions<T> {
  /** The same seed picks the same songs. */
  seed: string;
  size: number;
  /** At most this many songs of one artist. */
  perArtist: number;
  keyOf: (item: T) => string;
  artistOf: (item: T) => string;
  weigh: Weigh<T>;
}

/**
 * Picks by chance, where a song with twice the weight is about twice as likely.
 * Each song has a chance of its own, so one new song does not change all others.
 */
export function pick<T>(items: readonly T[], options: PickOptions<T>): T[] {
  const { seed, size, perArtist, keyOf, artistOf, weigh } = options;
  const drawn = items
    .flatMap((item) => {
      const weight = weigh(item);
      return weight > 0 ? [{ item, rank: -Math.log(chance(`${seed}:${keyOf(item)}`)) / weight }] : [];
    })
    .sort((a, b) => a.rank - b.rank);

  const picked: T[] = [];
  const taken = new Map<string, number>();
  for (const { item } of drawn) {
    if (picked.length === size) break;
    const artist = artistOf(item);
    const count = taken.get(artist) ?? 0;
    if (count === perArtist) continue;
    taken.set(artist, count + 1);
    picked.push(item);
  }
  return takeTurns(picked, artistOf);
}

/** Moves songs so that an artist rarely follows themselves. */
function takeTurns<T>(items: readonly T[], artistOf: (item: T) => string): T[] {
  const waiting = [...items];
  const ordered: T[] = [];
  let last: string | undefined;
  while (waiting.length > 0) {
    const other = waiting.findIndex((item) => artistOf(item) !== last);
    const [next] = waiting.splice(Math.max(other, 0), 1);
    ordered.push(next!);
    last = artistOf(next!);
  }
  return ordered;
}

/** A number between 0 and 1, never exactly either, that is always the same for a text. */
function chance(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  }
  // Texts that differ only at the end would otherwise get similar numbers.
  hash = Math.imul(hash ^ (hash >>> 16), 0x85ebca6b);
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35);
  return (((hash ^ (hash >>> 16)) >>> 0) + 0.5) / 2 ** 32;
}
