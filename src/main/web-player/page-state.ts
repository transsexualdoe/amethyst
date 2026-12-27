import type { Artwork, Track } from '@shared/track';
import type { WebPlayerCommand, WebPlayerState } from '@shared/web-player';
import { z } from 'zod';

/**
 * Runs in Apple's page and describes its player in plain values. The player is
 * MusicKit, which the page keeps in a global variable. It rounds the position
 * to seconds, so the element that makes the sound is asked as well. Nothing
 * else on the page is read, least of all its tokens.
 */
export const READ_PAGE = `(() => {
  const music = globalThis.MusicKit?.getInstance?.();
  if (!music) return null;
  const about = music.currentPlaybackTime;
  const sound = [...document.querySelectorAll('audio')].find((element) => Math.abs(element.currentTime - about) < 1.5);
  const item = music.nowPlayingItem;
  const of = item?.attributes ?? {};
  return {
    state: music.playbackState,
    seconds: sound ? sound.currentTime : about,
    duration: music.currentPlaybackDuration,
    volume: sound?.muted ? 0 : music.volume,
    shuffle: music.shuffleMode,
    repeat: music.repeatMode,
    item: item ? {
      id: item.id,
      type: item.type,
      playbackType: item.playbackType,
      catalogId: of.playParams?.catalogId,
      name: of.name,
      artistName: of.artistName,
      albumName: of.albumName,
      albumArtistName: of.albumArtistName,
      genre: Array.isArray(of.genreNames) ? of.genreNames.find((name) => name !== 'Music') : undefined,
      duration: of.durationInMillis,
      trackNumber: of.trackNumber,
      isLive: of.isLive === true,
      isExplicit: of.contentRating === 'explicit',
      url: of.url,
      artwork: of.artwork && {
        url: of.artwork.url,
        width: of.artwork.width,
        height: of.artwork.height,
        bgColor: of.artwork.bgColor,
      },
    } : null,
  };
})()`;

const MAX_TEXT = 500;
const PREVIEW = 1;
const STATES: Record<number, WebPlayerState['status']> = { 1: 'loading', 2: 'playing', 6: 'loading', 8: 'loading', 9: 'loading' };
const REPEATS = ['off', 'one', 'all'] as const;

const text = z
  .string()
  .transform((value) => value.trim().slice(0, MAX_TEXT) || undefined)
  .optional()
  .catch(undefined);
const count = z.number().nonnegative().optional().catch(undefined);

const pageSchema = z.object({
  state: z.number(),
  seconds: z.number().nonnegative().catch(0),
  duration: count,
  volume: z.number().transform((value) => Math.min(Math.max(value, 0), 1)).catch(1),
  shuffle: z.number().catch(0),
  repeat: z.number().catch(0),
  item: z
    .object({
      id: z.string().min(1).max(200),
      type: text,
      playbackType: count,
      catalogId: z.string().min(1).max(200).optional().catch(undefined),
      name: text,
      artistName: text,
      albumName: text,
      albumArtistName: text,
      genre: text,
      duration: count,
      trackNumber: count,
      isLive: z.boolean().catch(false),
      isExplicit: z.boolean().catch(false),
      url: z.string().max(2_000).optional().catch(undefined),
      artwork: z
        .object({
          url: z.string().max(2_000),
          width: count,
          height: count,
          bgColor: z.string().regex(/^[\da-f]{6}$/i).optional().catch(undefined),
        })
        .optional()
        .catch(undefined),
    })
    .nullable()
    .catch(null),
});

type PageItem = NonNullable<z.infer<typeof pageSchema>['item']>;

/** Turns what the page said into something the app can rely on, or `null`. */
export function parsePageState(answer: unknown, now: number): WebPlayerState | null {
  const parsed = pageSchema.safeParse(answer);
  if (!parsed.success) return null;
  const { state, seconds, duration, volume, shuffle, repeat, item } = parsed.data;
  return {
    status: STATES[state] ?? 'paused',
    track: item && trackOf(item),
    isPreview: item?.playbackType === PREVIEW,
    seconds,
    durationMs: item?.isLive ? 0 : Math.round((duration ?? 0) * 1_000) || (item?.duration ?? 0),
    volume,
    shuffle: shuffle === 1,
    repeat: REPEATS[repeat] ?? 'off',
    capturedAt: now,
  };
}

function trackOf(item: PageItem): Track {
  const isOwned = /^[il]\./.test(item.id);
  const catalogId = isOwned ? item.catalogId : item.isLive ? undefined : item.id;
  const artwork = artworkOf(item);
  const url = linkTo(item.url, (host) => host === 'music.apple.com');
  return {
    id: item.id,
    source: isOwned ? 'library' : 'catalog',
    ...(catalogId && { catalogId }),
    title: item.name ?? 'Unknown Song',
    artist: item.artistName ?? (item.isLive ? '' : 'Unknown Artist'),
    album: item.albumName ?? '',
    ...(item.albumArtistName && { albumArtist: item.albumArtistName }),
    ...(item.genre && { genre: item.genre }),
    durationMs: item.duration ?? 0,
    ...(item.trackNumber && { trackNumber: item.trackNumber }),
    explicit: item.isExplicit,
    ...(url && { url }),
    ...(artwork && { artwork }),
    ...(item.isLive && { live: true }),
  };
}

function artworkOf({ artwork }: PageItem): Artwork | undefined {
  if (!artwork || !linkTo(artwork.url, (host) => host.endsWith('.mzstatic.com'))) return undefined;
  const { url, width, height, bgColor } = artwork;
  return { url, ...(width && { width }), ...(height && { height }), ...(bgColor && { bgColor }) };
}

function linkTo(url: string | undefined, isAllowed: (host: string) => boolean): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const { protocol, hostname } = new URL(url);
  return protocol === 'https:' && isAllowed(hostname) ? url : undefined;
}

export function commandScript(command: WebPlayerCommand): string {
  return `(() => { const music = globalThis.MusicKit?.getInstance?.(); if (music) void (music.${actionOf(command)}); })()`;
}

function actionOf(command: WebPlayerCommand): string {
  switch (command.type) {
    case 'play':
      return 'play()';
    case 'pause':
      return 'pause()';
    case 'next':
      return 'skipToNextItem()';
    case 'previous':
      return 'skipToPreviousItem()';
    case 'seek':
      return `seekToTime(${Number(command.seconds)})`;
    case 'volume':
      return `volume = ${Number(command.level)}`;
    case 'shuffle':
      return `shuffleMode = ${command.isOn ? 1 : 0}`;
    case 'repeat':
      return `repeatMode = ${REPEATS.indexOf(command.mode)}`;
  }
}
