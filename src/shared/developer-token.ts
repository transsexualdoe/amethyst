export type TokenStatus =
  | 'valid'
  | 'expiring'
  | 'expired'
  | 'too-long'
  | 'wrong-algorithm'
  | 'wrong-origin'
  | 'incomplete'
  | 'private-key'
  | 'malformed';

export interface TokenReport {
  status: TokenStatus;
  /** Whether it is worth trying this token against Apple's servers. */
  usable: boolean;
  /** One plain sentence for the settings screen. */
  message: string;
  teamId?: string;
  keyId?: string;
  /** Milliseconds since 1970. */
  expiresAt?: number;
}

const DAY_MS = 86_400_000;
/** Apple refuses tokens that end more than this far in the future. */
export const MAX_TOKEN_LIFETIME_SECONDS = 15_777_000;
const EXPIRY_WARNING_DAYS = 14;

/** Undoes the usual copy-and-paste damage: quotes, prefixes and line breaks. */
export function cleanDeveloperToken(input: string): string {
  return input
    .trim()
    .replace(/^APPLE_DEVELOPER_TOKEN\s*=/i, '')
    .replace(/["'`]/g, '')
    .trim()
    .replace(/^Bearer\s+/i, '')
    .replace(/\s+/g, '');
}

/**
 * Reads a developer token without checking its signature, which only Apple can
 * do. This catches the common mistakes before MusicKit fails with a bare 401.
 */
export function inspectDeveloperToken(token: string, now: number, origin?: string): TokenReport {
  if (/PRIVATE\s*KEY/i.test(token)) {
    return {
      status: 'private-key',
      usable: false,
      message:
        'This is your private key, not a developer token. Keep it secret, and run “npm run token” to make a token from it.',
    };
  }

  const [headerPart, claimsPart, signature, ...rest] = token.split('.');
  const header = decodeSegment(headerPart);
  const claims = decodeSegment(claimsPart);
  if (!header || !claims || !signature || rest.length > 0) {
    return {
      status: 'malformed',
      usable: false,
      message: 'This is not a developer token. It should be three long parts joined by dots, starting with “eyJ”.',
    };
  }

  const teamId = readString(claims['iss']);
  const keyId = readString(header['kid']);
  const expiresAt = typeof claims['exp'] === 'number' ? claims['exp'] * 1000 : undefined;
  const details = {
    ...(teamId && { teamId }),
    ...(keyId && { keyId }),
    ...(expiresAt !== undefined && { expiresAt }),
  };

  if (header['alg'] !== 'ES256') {
    return {
      ...details,
      status: 'wrong-algorithm',
      usable: false,
      message: 'Apple only accepts tokens signed with ES256. Make a new one with “npm run token”.',
    };
  }
  if (!teamId || !keyId || expiresAt === undefined) {
    const missing = !teamId ? 'Team ID' : !keyId ? 'Key ID' : 'expiry date';
    return { ...details, status: 'incomplete', usable: false, message: `This token has no ${missing}.` };
  }
  if (expiresAt <= now) {
    return {
      ...details,
      status: 'expired',
      usable: false,
      message: `This token expired on ${formatDate(expiresAt)}. Make a new one with “npm run token”.`,
    };
  }
  if (expiresAt - now > MAX_TOKEN_LIFETIME_SECONDS * 1000) {
    return {
      ...details,
      status: 'too-long',
      usable: false,
      message: 'This token lasts longer than the six months Apple allows, so Apple will refuse it.',
    };
  }
  const origins = claims['origin'];
  if (origin && Array.isArray(origins) && origins.length > 0 && !origins.includes(origin)) {
    return {
      ...details,
      status: 'wrong-origin',
      usable: false,
      message: `This token is locked to another website. Make one without an “origin” claim, or add ${origin} to it.`,
    };
  }

  const daysLeft = Math.floor((expiresAt - now) / DAY_MS);
  if (daysLeft <= EXPIRY_WARNING_DAYS) {
    const remaining = daysLeft < 1 ? 'less than a day' : daysLeft === 1 ? '1 day' : `${daysLeft} days`;
    return { ...details, status: 'expiring', usable: true, message: `This token runs out in ${remaining}.` };
  }
  return { ...details, status: 'valid', usable: true, message: `Valid until ${formatDate(expiresAt)}.` };
}

function decodeSegment(segment: string | undefined): Record<string, unknown> | undefined {
  if (!segment) return undefined;
  try {
    const binary = atob(segment.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}
