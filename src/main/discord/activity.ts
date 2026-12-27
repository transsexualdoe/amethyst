import type { PlaybackSnapshot } from '@shared/presence';
import type { SetActivity } from '@xhayper/discord-rpc';

/** Discord's own numbers: activity type “Listening”, status text from `details`. */
const LISTENING = 2;
const SHOW_DETAILS = 2;

const MIN_TEXT = 2;
const MAX_TEXT = 128;
const MAX_URL = 256;
/** An invisible letter. Discord trims ordinary spaces, then refuses the text. */
const FILLER = '\u3164';

/** Turns what is playing into a Discord activity, or `null` to show nothing. */
export function buildActivity(snapshot: PlaybackSnapshot | null, now: number): SetActivity | null {
  if (!snapshot) return null;

  const artist = snapshot.artist.trim();
  const state = snapshot.isPlaying ? artist : ['Paused', artist].filter(Boolean).join(' • ');

  return {
    type: LISTENING,
    statusDisplayType: SHOW_DETAILS,
    ...optional('details', fitText(snapshot.title)),
    ...optional('detailsUrl', fitUrl(snapshot.trackUrl)),
    ...optional('state', fitText(state)),
    ...optional('largeImageKey', fitUrl(snapshot.artworkUrl)),
    ...optional('largeImageText', fitText(snapshot.album)),
    ...clock(snapshot, now),
  };
}

/** Discord draws the elapsed and remaining time itself from these two moments. */
function clock(snapshot: PlaybackSnapshot, now: number): Pick<SetActivity, 'startTimestamp' | 'endTimestamp'> {
  if (!snapshot.isPlaying) return {};
  const startTimestamp = Math.round(snapshot.capturedAt - snapshot.positionMs);
  if (snapshot.durationMs <= 0) return { startTimestamp };

  const endTimestamp = Math.round(startTimestamp + snapshot.durationMs);
  return endTimestamp > now ? { startTimestamp, endTimestamp } : {};
}

function fitText(text: string): string | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  if (trimmed.length <= MAX_TEXT) return trimmed.padEnd(MIN_TEXT, FILLER);

  let short = '';
  for (const character of trimmed) {
    if (short.length + character.length > MAX_TEXT - 1) break;
    short += character;
  }
  return `${short.trimEnd()}…`;
}

function fitUrl(url: string | undefined): string | undefined {
  return url?.startsWith('https://') && url.length <= MAX_URL ? url : undefined;
}

function optional<Key extends string>(key: Key, value: string | undefined): Partial<Record<Key, string>> {
  return value === undefined ? {} : ({ [key]: value } as Record<Key, string>);
}
