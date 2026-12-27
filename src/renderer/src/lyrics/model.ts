export interface LyricWord {
  startMs: number;
  endMs: number;
  text: string;
}

export interface LyricLine {
  startMs: number;
  endMs: number;
  /** Empty for a break without singing. */
  text: string;
  /** Present when the source times every word. */
  words?: LyricWord[];
}

export interface Lyrics {
  /** Plain lyrics have no times, so all of theirs are 0. */
  kind: 'synced' | 'plain';
  lines: LyricLine[];
}

const INTERLUDE_MS = 7_000;

export function plainLyrics(texts: readonly string[]): Lyrics | null {
  if (!texts.some((text) => text !== '')) return null;
  return { kind: 'plain', lines: texts.map((text) => ({ startMs: 0, endMs: 0, text })) };
}

/** The last line that has started, or −1 before the first. */
export function activeLineIndex(lines: readonly LyricLine[], timeMs: number): number {
  let low = 0;
  let high = lines.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (lines[middle]!.startMs <= timeMs) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/** Adds an empty line for each long break, so the view can show the music going on. */
export function addInterludes(lines: readonly LyricLine[]): LyricLine[] {
  let end = 0;
  return lines.flatMap((line) => {
    const breakLine = { startMs: end, endMs: line.startMs, text: '' };
    end = Math.max(end, line.endMs);
    return breakLine.endMs - breakLine.startMs >= INTERLUDE_MS ? [breakLine, line] : [line];
  });
}
