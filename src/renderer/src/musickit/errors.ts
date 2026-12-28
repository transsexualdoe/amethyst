export type MusicErrorCode =
  | 'not-connected'
  | 'token-rejected'
  | 'sign-in-required'
  | 'sign-in-expired'
  | 'sign-in-cancelled'
  | 'subscription-required'
  | 'unavailable'
  | 'restricted'
  | 'device-limit'
  | 'drm'
  | 'widevine-missing'
  | 'not-found'
  | 'refused'
  | 'mixed-queue'
  | 'file-missing'
  | 'file-unsupported'
  | 'busy'
  | 'offline'
  | 'unknown';

/** A problem with playing music, explained in a sentence people can act on. */
export class MusicError extends Error {
  readonly code: MusicErrorCode;

  constructor(code: MusicErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'MusicError';
    this.code = code;
  }
}

const MESSAGES: Record<MusicErrorCode, string> = {
  'not-connected': 'This song is from Apple Music. Play it under Apple Music, or add a developer token in Settings.',
  'token-rejected': 'Apple did not accept the developer token. Check it in Settings, or make a new one.',
  'sign-in-required': 'Sign in with an Apple Music subscription to play this.',
  'sign-in-expired': 'Apple Music needs you to sign in again.',
  'sign-in-cancelled': 'Signing in was cancelled.',
  'subscription-required': 'Full songs need an active Apple Music subscription.',
  unavailable: 'Apple Music does not offer this in your country or region right now.',
  restricted: 'The content restrictions on this Apple Account do not allow this.',
  'device-limit': 'Apple Music is already playing on another device with this account.',
  drm: 'Apple did not give this copy of Amethyst a licence for the full song. Run “npm run drm:sign”, then restart the app.',
  'widevine-missing': 'Full songs need Widevine, which is not installed. Restart Amethyst while you are online to download it.',
  'not-found': 'Apple Music no longer has this.',
  refused: 'Apple Music refused this request.',
  'mixed-queue': 'Your own files and Apple Music cannot share one queue. Play this song by itself instead.',
  'file-missing': 'The file is no longer in its place. If it is on another drive, connect that first.',
  'file-unsupported': 'The file is damaged, or in a format Amethyst cannot play.',
  busy: 'Apple Music is not responding properly at the moment. Try again shortly.',
  offline: 'Apple Music cannot be reached. Check your internet connection.',
  unknown: 'Something went wrong with Apple Music. Try again.',
};

/** MusicKit's reason codes, grouped by what they mean for the listener. */
const CODES: Record<string, MusicErrorCode> = {
  AUTHORIZATION_ERROR: 'sign-in-expired',
  TOKEN_EXPIRED: 'sign-in-expired',
  UNAUTHORIZED_ERROR: 'token-rejected',
  CONFIGURATION_ERROR: 'token-rejected',
  ACCESS_DENIED: 'refused',
  SUBSCRIPTION_ERROR: 'subscription-required',
  STREAM_UPSELL: 'subscription-required',
  CONTENT_EQUIVALENT: 'unavailable',
  CONTENT_UNAVAILABLE: 'unavailable',
  GEO_BLOCK: 'unavailable',
  AGE_GATE: 'restricted',
  CONTENT_RESTRICTED: 'restricted',
  DEVICE_LIMIT: 'device-limit',
  CONTENT_UNSUPPORTED: 'widevine-missing',
  MEDIA_CERTIFICATE: 'drm',
  MEDIA_KEY: 'drm',
  MEDIA_LICENSE: 'drm',
  MEDIA_SESSION: 'drm',
  OUTPUT_RESTRICTED: 'drm',
  UNSUPPORTED_ERROR: 'drm',
  WIDEVINE_CDM_EXPIRED: 'drm',
  NOT_FOUND: 'not-found',
  QUOTA_EXCEEDED: 'busy',
  SERVER_ERROR: 'busy',
  SERVICE_UNAVAILABLE: 'busy',
  NETWORK_ERROR: 'offline',
};

export function musicError(code: MusicErrorCode, cause?: unknown): MusicError {
  return new MusicError(code, MESSAGES[code], { cause });
}

/** Turns anything MusicKit or the browser throws into an explained error. */
export function toMusicError(error: unknown): MusicError {
  if (error instanceof MusicError) return error;
  const reason = readReason(error);
  if (reason && CODES[reason]) return musicError(CODES[reason], error);
  if (error instanceof TypeError && /fetch|network/i.test(error.message)) return musicError('offline', error);
  return musicError('unknown', error);
}

const HIDES_SUBSCRIPTION = new Set<MusicErrorCode>(['drm', 'widevine-missing', 'unknown']);

/**
 * What a playback error really means for an account without a subscription.
 * MusicKit does not check that first, so it trips over something else later.
 */
export function withoutSubscription(error: MusicError): MusicError {
  return HIDES_SUBSCRIPTION.has(error.code) ? musicError('subscription-required', error) : error;
}

/** The HTTP status behind an error from MusicKit's API client, if there is one. */
export function httpStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('data' in error)) return undefined;
  const { data } = error;
  if (typeof data !== 'object' || data === null || !('status' in data)) return undefined;
  return typeof data.status === 'number' ? data.status : undefined;
}

function readReason(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('reason' in error)) return undefined;
  return typeof error.reason === 'string' ? error.reason : undefined;
}
