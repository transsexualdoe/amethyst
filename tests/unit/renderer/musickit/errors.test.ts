import { describe, expect, test } from 'vitest';
import { MusicError, musicError, toMusicError, withoutSubscription } from '@/musickit/errors';

const mkError = (reason: string, status?: number) =>
  Object.assign(new Error(reason), { reason, ...(status && { data: { status } }) });

describe('toMusicError', () => {
  test.each([
    ['SUBSCRIPTION_ERROR', 'subscription-required'],
    ['CONTENT_UNAVAILABLE', 'unavailable'],
    ['GEO_BLOCK', 'unavailable'],
    ['CONTENT_RESTRICTED', 'restricted'],
    ['DEVICE_LIMIT', 'device-limit'],
    ['MEDIA_LICENSE', 'drm'],
    ['CONTENT_UNSUPPORTED', 'widevine-missing'],
    ['MEDIA_KEY', 'drm'],
    ['AUTHORIZATION_ERROR', 'sign-in-expired'],
    ['UNAUTHORIZED_ERROR', 'token-rejected'],
    ['QUOTA_EXCEEDED', 'busy'],
    ['SERVICE_UNAVAILABLE', 'busy'],
    ['NOT_FOUND', 'not-found'],
    ['NETWORK_ERROR', 'offline'],
    ['SOMETHING_NEW', 'unknown'],
  ])('explains %s', (reason, code) => {
    const error = toMusicError(mkError(reason));
    expect(error).toBeInstanceOf(MusicError);
    expect(error.code).toBe(code);
    expect(error.message).toMatch(/^[A-Z].*\.$/);
    expect(error.message).not.toContain(reason);
  });

  test('tells people how to fix refused song licences', () => {
    expect(toMusicError(mkError('MEDIA_LICENSE')).message).toContain('npm run drm:sign');
  });

  test('recognises a lost connection', () => {
    expect(toMusicError(new TypeError('Failed to fetch')).code).toBe('offline');
  });

  test('keeps an error that is already explained', () => {
    const original = new MusicError('unavailable', 'Gone.');
    expect(toMusicError(original)).toBe(original);
  });

  test.each([undefined, null, 0, 'text', {}])('copes with %j being thrown', (value) => {
    expect(toMusicError(value).code).toBe('unknown');
  });
});

describe('withoutSubscription', () => {
  test.each(['drm', 'widevine-missing', 'unknown'] as const)('blames the subscription, not “%s”', (code) => {
    expect(withoutSubscription(musicError(code)).code).toBe('subscription-required');
  });

  test.each(['offline', 'unavailable', 'sign-in-expired'] as const)('leaves “%s” alone', (code) => {
    const error = musicError(code);
    expect(withoutSubscription(error)).toBe(error);
  });
});
