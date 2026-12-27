import { WEB_PLAYER_PARTITION, WEB_PLAYER_URL } from '@shared/web-player';

/** Rules for what the page may open, use and ask of the main process. */

const SIGN_IN_HOST = 'authorize.music.apple.com';
/** `mediaKeySystem` is what Chromium calls the DRM needed for full songs. */
const ALLOWED_PERMISSIONS = new Set(['mediaKeySystem', 'fullscreen', 'clipboard-sanitized-write']);

export type PopupPolicy = 'sign-in' | 'browser' | 'refuse';

/** Decides where a link or `window.open` call may go. */
export function popupPolicy(url: string): PopupPolicy {
  const parsed = parseUrl(url);
  if (parsed?.protocol !== 'https:' || parsed.username || parsed.password) return 'refuse';
  return parsed.hostname === SIGN_IN_HOST ? 'sign-in' : 'browser';
}

/** The sign-in window moves between Apple's own sites, and nowhere else. */
export function isAppleUrl(url: string): boolean {
  const parsed = parseUrl(url);
  return parsed?.protocol === 'https:' && (parsed.hostname === 'apple.com' || parsed.hostname.endsWith('.apple.com'));
}

export function isAppUrl(url: string, appOrigin: string): boolean {
  return parseUrl(url)?.origin === appOrigin;
}

/** Capturing the computer's sound is allowed only while the haptics are following it. */
export function isAllowedPermission(
  permission: string,
  url: string,
  appOrigin: string,
  { capturesSound = false }: { capturesSound?: boolean } = {},
): boolean {
  if (!isAppUrl(url, appOrigin)) return false;
  return ALLOWED_PERMISSIONS.has(permission) || (permission === 'display-capture' && capturesSound);
}

/** Whether a `<webview>` the page wants to create is the one for Apple's web player. */
export function isWebPlayerView({ src, partition }: { src?: string; partition?: string }): boolean {
  return partition === WEB_PLAYER_PARTITION && parseUrl(src ?? '')?.origin === new URL(WEB_PLAYER_URL).origin;
}

/** Apple's web player moves between Apple's sites. Other links open in the browser. */
export function webPlayerLink(url: string): 'stay' | 'browser' | 'refuse' {
  if (popupPolicy(url) === 'refuse') return 'refuse';
  return isAppleUrl(url) ? 'stay' : 'browser';
}

export function isAllowedToWebPlayer(permission: string, url: string): boolean {
  return isAppleUrl(url) && ALLOWED_PERMISSIONS.has(permission);
}

/** Only the app's own top-level page may send messages to the main process. */
export function isTrustedSender(frame: { url: string; parent: unknown } | null, appOrigin: string): boolean {
  return frame !== null && frame.parent === null && isAppUrl(frame.url, appOrigin);
}

function parseUrl(url: string): URL | undefined {
  return URL.canParse(url) ? new URL(url) : undefined;
}
