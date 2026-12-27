import { type LyricLine, type Lyrics, plainLyrics } from './model';

const TIMED_LINE = /^\s*((?:\[\d+:\d{1,2}(?:[.:]\d+)?\]\s*)+)(.*)$/;
const TIME = /\[(\d+):(\d{1,2})(?:[.:](\d+))?\]/g;
const WORD_TIME = /<\d+:\d{1,2}(?:[.:]\d+)?>/g;
/** Only the names the format knows: “[Chorus: Somebody]” is part of the lyrics. */
const DETAIL = /^\s*\[(al|ar|au|by|id|la|length|lr|offset|re|ti|tool|ve|#):(.*)\]\s*$/i;
/** The format does not say when the last line ends. */
const LAST_LINE_MS = 5_000;

/** Reads LRC, the format of most lyrics on the web. */
export function parseLrc(text: string): Lyrics | null {
  const timed: { startMs: number; text: string }[] = [];
  const untimed: string[] = [];
  let offsetMs = 0;

  for (const line of text.split(/\r?\n/)) {
    const match = TIMED_LINE.exec(line);
    if (match) {
      const words = match[2]!.replace(WORD_TIME, ' ').replace(/\s+/g, ' ').trim();
      for (const [, minutes, seconds, fraction = '0'] of match[1]!.matchAll(TIME)) {
        const startMs = (Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction}`)) * 1_000;
        timed.push({ startMs: Math.round(startMs), text: words });
      }
      continue;
    }
    const detail = DETAIL.exec(line);
    if (!detail) untimed.push(line.trim());
    // A positive offset makes the lyrics appear sooner.
    else if (detail[1]!.toLowerCase() === 'offset') offsetMs = Number(detail[2]) || 0;
  }

  if (timed.length === 0) {
    while (untimed.at(-1) === '') untimed.pop();
    return plainLyrics(untimed);
  }

  timed.sort((a, b) => a.startMs - b.startMs);
  const lines: LyricLine[] = timed.map(({ startMs, text: words }, index) => ({
    startMs: Math.max(startMs - offsetMs, 0),
    endMs: Math.max((timed[index + 1]?.startMs ?? startMs + LAST_LINE_MS) - offsetMs, 0),
    text: words,
  }));
  // An empty line only marks where the one before it ends.
  const sung = lines.filter((line) => line.text !== '');
  return sung.length > 0 ? { kind: 'synced', lines: sung } : null;
}
