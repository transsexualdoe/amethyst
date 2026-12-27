import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import { resolveAsset } from '../../../src/main/app-files';
import {
  isAllowedPermission,
  isAllowedToWebPlayer,
  isAppUrl,
  isTrustedSender,
  isWebPlayerView,
  popupPolicy,
  webPlayerLink,
} from '../../../src/main/security';

const APP = 'http://amethyst.localhost';

describe('resolveAsset', () => {
  const root = resolve('/app/out/renderer');

  test('serves the page and its files', () => {
    expect(resolveAsset(root, '/')).toBe(resolve(root, 'index.html'));
    expect(resolveAsset(root, '/assets/index-1a2b.js')).toBe(resolve(root, 'assets/index-1a2b.js'));
    expect(resolveAsset(root, '/assets/with%20space.woff2')).toBe(resolve(root, 'assets/with space.woff2'));
  });

  test.each([
    '/../main/index.js',
    '/..%2f..%2fsecrets.json',
    '/%2e%2e/%2e%2e/secrets.json',
    '/..%5c..%5csecrets.json',
    '/assets/../../../etc/passwd',
    '/C:/Windows/win.ini',
    '/%00',
    '/%E0%A4%A',
  ])('never leaves the UI folder for %s', (pathname) => {
    expect(resolveAsset(root, pathname)).toBeNull();
  });

  test('does not confuse a sibling folder with a similar name', () => {
    expect(resolveAsset(root, '/../renderer-secrets/key.pem')).toBeNull();
  });
});

describe('popupPolicy', () => {
  test('opens only Apple Music sign-in inside the app', () => {
    expect(popupPolicy('https://authorize.music.apple.com/woa?a=1')).toBe('sign-in');
  });

  test.each(['https://music.apple.com/us/album/1', 'https://discord.com/developers/applications'])(
    'sends %s to the web browser',
    (url) => expect(popupPolicy(url)).toBe('browser'),
  );

  test.each([
    'http://authorize.music.apple.com/woa',
    'https://user:pass@example.com/',
    'file:///C:/Windows/System32/calc.exe',
    'javascript:alert(1)',
    'ms-settings:privacy',
    'not a url',
    '',
  ])('refuses %j', (url) => expect(popupPolicy(url)).toBe('refuse'));

  test('is not fooled by look-alike hosts', () => {
    expect(popupPolicy('https://authorize.music.apple.com.evil.example/woa')).toBe('browser');
  });
});

describe('isAppUrl', () => {
  test('accepts only the exact origin', () => {
    expect(isAppUrl(`${APP}/index.html#x`, APP)).toBe(true);
    expect(isAppUrl('http://amethyst.localhost:8080/', APP)).toBe(false);
    expect(isAppUrl('http://amethyst.localhost.evil.example/', APP)).toBe(false);
    expect(isAppUrl('https://amethyst.localhost/', APP)).toBe(false);
    expect(isAppUrl('garbage', APP)).toBe(false);
  });
});

describe('isTrustedSender', () => {
  test('accepts the main page only, not frames or other sites', () => {
    expect(isTrustedSender({ url: `${APP}/`, parent: null }, APP)).toBe(true);
    expect(isTrustedSender({ url: `${APP}/`, parent: {} }, APP)).toBe(false);
    expect(isTrustedSender({ url: 'https://authorize.music.apple.com/woa', parent: null }, APP)).toBe(false);
    expect(isTrustedSender(null, APP)).toBe(false);
  });
});

describe('isAllowedPermission', () => {
  test('gives the app what playback needs, and nobody anything else', () => {
    expect(isAllowedPermission('mediaKeySystem', `${APP}/`, APP)).toBe(true);
    expect(isAllowedPermission('fullscreen', `${APP}/`, APP)).toBe(true);
    expect(isAllowedPermission('media', `${APP}/`, APP)).toBe(false);
    expect(isAllowedPermission('geolocation', `${APP}/`, APP)).toBe(false);
    expect(isAllowedPermission('mediaKeySystem', 'https://example.com/', APP)).toBe(false);
  });

  test('allows capturing sound only while it is needed, and only to the app', () => {
    expect(isAllowedPermission('display-capture', `${APP}/`, APP)).toBe(false);
    expect(isAllowedPermission('display-capture', `${APP}/`, APP, { capturesSound: true })).toBe(true);
    expect(isAllowedPermission('display-capture', 'https://example.com/', APP, { capturesSound: true })).toBe(false);
    expect(isAllowedPermission('media', `${APP}/`, APP, { capturesSound: true })).toBe(false);
  });
});

describe('the view of Apple’s web player', () => {
  const view = { src: 'https://music.apple.com/', partition: 'persist:apple-music' };

  test('may only show Apple Music, in a storage of its own', () => {
    expect(isWebPlayerView(view)).toBe(true);
    expect(isWebPlayerView({ ...view, src: 'https://example.com/' })).toBe(false);
    expect(isWebPlayerView({ ...view, src: 'https://music.apple.com.example.com/' })).toBe(false);
    expect(isWebPlayerView({ ...view, src: 'file:///C:/' })).toBe(false);
    expect(isWebPlayerView({ src: view.src })).toBe(false);
    expect(isWebPlayerView({ ...view, partition: '' })).toBe(false);
  });

  test.each([
    ['https://music.apple.com/us/album/1', 'stay'],
    ['https://idmsa.apple.com/signin', 'stay'],
    ['https://example.com/', 'browser'],
    ['https://apple.com.example.com/', 'browser'],
    ['http://music.apple.com/', 'refuse'],
    ['music://us/album/1', 'refuse'],
    ['itms-apps://apps.apple.com', 'refuse'],
    ['file:///C:/Windows', 'refuse'],
    ['javascript:alert(1)', 'refuse'],
  ])('a link to %s: %s', (url, answer) => expect(webPlayerLink(url)).toBe(answer));

  test('gets what playing songs needs and nothing more', () => {
    const allowed = (permission: string, url = 'https://music.apple.com/') => isAllowedToWebPlayer(permission, url);
    expect(allowed('mediaKeySystem')).toBe(true);
    expect(allowed('fullscreen')).toBe(true);
    for (const permission of ['media', 'geolocation', 'notifications', 'display-capture', 'openExternal']) {
      expect(allowed(permission), permission).toBe(false);
    }
    expect(allowed('mediaKeySystem', 'https://example.com/')).toBe(false);
  });
});
