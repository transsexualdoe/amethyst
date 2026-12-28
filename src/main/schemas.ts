import type { CurrentLyrics } from '@shared/current-lyrics';
import type { Lookup } from '@shared/files';
import type { HapticsSettings, Tempo } from '@shared/haptics';
import type { ListeningHistory } from '@shared/listening';
import type { LocalPlaylist } from '@shared/local-playlists';
import type { PlaybackSnapshot } from '@shared/presence';
import { type SettingsPatch, TEXT_SIZES } from '@shared/settings';
import type { Track } from '@shared/track';
import type { WebPlayerCommand } from '@shared/web-player';
import { z } from 'zod';

/**
 * Checks for data that comes from outside the main process: messages from the
 * page and files on disk. `satisfies` keeps each one in step with its type.
 */

const text = z.string().max(4000);
const id = z.string().min(1).max(300);
const webUrl = z.string().max(4000);

export const trackSchema = z.object({
  id,
  source: z.enum(['catalog', 'library', 'file']),
  catalogId: id.optional(),
  title: text,
  artist: text,
  album: text,
  albumArtist: text.optional(),
  genre: text.optional(),
  durationMs: z.number().nonnegative(),
  trackNumber: z.number().optional(),
  discNumber: z.number().optional(),
  releaseDate: text.optional(),
  dateAdded: text.optional(),
  artwork: z
    .object({
      url: webUrl,
      width: z.number().optional(),
      height: z.number().optional(),
      bgColor: text.optional(),
    })
    .optional(),
  explicit: z.boolean(),
  playParams: z.record(z.string(), z.unknown()).optional(),
  previewUrl: webUrl.optional(),
  url: webUrl.optional(),
  libraryAlbumId: id.optional(),
  hasFoundDetails: z.boolean().optional(),
  live: z.boolean().optional(),
}) satisfies z.ZodType<Track>;

export const localPlaylistsSchema = z.array(
  z.object({
    id,
    name: z.string().min(1).max(1000),
    description: text,
    createdAt: text,
    updatedAt: text,
    tracks: z.array(trackSchema),
  }),
) satisfies z.ZodType<LocalPlaylist[]>;

export const playbackSnapshotSchema = z
  .object({
    title: text,
    artist: text,
    album: text,
    artworkUrl: webUrl.optional(),
    trackUrl: webUrl.optional(),
    durationMs: z.number().nonnegative(),
    positionMs: z.number().nonnegative(),
    isPlaying: z.boolean(),
    capturedAt: z.number(),
  })
  .nullable() satisfies z.ZodType<PlaybackSnapshot | null>;

const lyricsText = z.string().max(200_000);

export const currentLyricsSchema = z
  .object({
    trackName: text,
    artistName: text,
    albumName: text,
    duration: z.number().nonnegative(),
    syncedLyrics: lyricsText.nullable(),
    plainLyrics: lyricsText,
  })
  .nullable() satisfies z.ZodType<CurrentLyrics | null>;

const share = z.number().min(0).max(1);

export const hapticsSettingsSchema = z.object({
  enabled: z.boolean(),
  url: z.string().trim().max(300),
  maxIntensity: share,
  mode: z.enum(['sound', 'tap', 'pattern']),
  follow: z.enum(['bass', 'loudness', 'beat']),
  sensitivity: share,
  smoothing: share,
  autoLevel: z.boolean(),
  pattern: z.enum(['pulse', 'wave', 'ramp', 'heartbeat', 'steady']),
  patternSpeed: z.number().min(5).max(240),
  patternIntensity: share,
}) satisfies z.ZodType<HapticsSettings>;

export const hapticLevelSchema = share.nullable();
export const tempoSchema = z.object({
  bpm: z.number().min(20).max(400),
  offsetMs: z.number().min(0),
}) satisfies z.ZodType<Tempo>;
export const tempoEntrySchema = z.object({ key: id, tempo: tempoSchema.nullable() });

export const webPlayerCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.enum(['play', 'pause', 'next', 'previous']) }),
  z.object({ type: z.literal('seek'), seconds: z.number().nonnegative() }),
  z.object({ type: z.literal('volume'), level: share }),
  z.object({ type: z.literal('shuffle'), isOn: z.boolean() }),
  z.object({ type: z.literal('repeat'), mode: z.enum(['off', 'one', 'all']) }),
]) satisfies z.ZodType<WebPlayerCommand>;

export const settingsPatchSchema = z.object({
  discord: z.object({ enabled: z.boolean().optional(), clientId: z.string().trim().max(40).optional() }).optional(),
  lyrics: z.object({ useLrclib: z.boolean().optional() }).optional(),
  haptics: hapticsSettingsSchema.partial().optional(),
  webPlayer: z.object({ enabled: z.boolean().optional() }).optional(),
  phone: z.object({ enabled: z.boolean() }).optional(),
  files: z.object({ lookUp: z.boolean().optional() }).optional(),
  appearance: z.object({ textSize: z.enum(TEXT_SIZES) }).optional(),
}) satisfies z.ZodType<SettingsPatch>;

export const pluginIdSchema = z.string().min(1).max(64);
export const pluginTurnSchema = z.object({ id: pluginIdSchema, isOn: z.boolean() });
export const pluginSourceSchema = z.enum(['folder', 'zip']);
export const pluginDataSchema = z.object({ id: pluginIdSchema, json: z.string().max(10_000_000) });

export const developerTokenSchema = z.string().trim().min(1).max(8000).nullable();
export const playCountKeySchema = id;
export const listeningHistorySchema = z.record(
  z.string(),
  z.object({ plays: z.array(z.number().nonnegative()), skips: z.number().int().nonnegative() }),
) satisfies z.ZodType<ListeningHistory>;
export const externalUrlSchema = z.url({ protocol: /^https$/ }).max(4000);

export const lookupSchema = z.object({ id, lookup: z.enum(['again', 'decline']) }) satisfies z.ZodType<{ id: string; lookup: Lookup }>;

/** A folder from the list of music folders. Any other is ignored. */
export const folderPathSchema = z.string().max(32_767);
