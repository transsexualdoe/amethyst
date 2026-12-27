import { describe, expect, test, vi } from 'vitest';
import { AppleMusicApi, type ApiRequest } from '@/musickit/api';

const mkError = (status: number, reason: string) => Object.assign(new Error(reason), { reason, data: { status } });

function open(request: ApiRequest) {
  return new AppleMusicApi({ request, retryDelayMs: 1 });
}

/** A library list of `total` items, served in pages like Apple's. */
function pagedLibrary(total: number, options: { withTotal?: boolean } = {}) {
  const requests: { limit: number; offset: number }[] = [];
  const request: ApiRequest = async (_path, parameters) => {
    const limit = Number(parameters?.['limit'] ?? 25);
    const offset = Number(parameters?.['offset'] ?? 0);
    requests.push({ limit, offset });
    await new Promise((resolve) => setTimeout(resolve, Math.random() * 5));
    const data = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, index) => ({
      id: String(offset + index),
      type: 'library-songs',
    }));
    const next = offset + limit < total ? `/v1/me/library/songs?offset=${offset + limit}` : undefined;
    return { data: { data, ...(next && { next }), ...(options.withTotal !== false && { meta: { total } }) } };
  };
  return { request, requests };
}

describe('AppleMusicApi', () => {
  test('tries again when Apple is busy, then succeeds', async () => {
    const request = vi
      .fn<ApiRequest>()
      .mockRejectedValueOnce(mkError(429, 'QUOTA_EXCEEDED'))
      .mockRejectedValueOnce(mkError(503, 'SERVICE_UNAVAILABLE'))
      .mockResolvedValueOnce({ data: { data: ['ok'] } });
    expect(await open(request).get('/v1/test')).toEqual({ data: ['ok'] });
    expect(request).toHaveBeenCalledTimes(3);
  });

  test('gives up after a few attempts', async () => {
    const request = vi.fn<ApiRequest>().mockRejectedValue(mkError(500, 'SERVER_ERROR'));
    await expect(open(request).get('/v1/test')).rejects.toMatchObject({ code: 'busy' });
    expect(request).toHaveBeenCalledTimes(4);
  });

  test('does not repeat a request that will never work', async () => {
    const request = vi.fn<ApiRequest>().mockRejectedValue(mkError(404, 'NOT_FOUND'));
    await expect(open(request).get('/v1/test')).rejects.toMatchObject({ code: 'not-found' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test('does not repeat a change, because the first attempt may have worked', async () => {
    const request = vi.fn<ApiRequest>().mockRejectedValue(mkError(500, 'SERVER_ERROR'));
    await expect(open(request).send('POST', '/v1/me/library/playlists', {})).rejects.toMatchObject({ code: 'busy' });
    expect(request).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['/v1/catalog/us/charts', 401, 'UNAUTHORIZED_ERROR', 'token-rejected'],
    ['/v1/me/library/songs', 401, 'UNAUTHORIZED_ERROR', 'sign-in-expired'],
    ['/v1/me/library/songs', 403, 'ACCESS_DENIED', 'sign-in-expired'],
  ])('knows what a refusal of %s with %i means', async (path, status, reason, code) => {
    const request: ApiRequest = () => Promise.reject(mkError(status, reason));
    await expect(open(request).get(path)).rejects.toMatchObject({ code });
  });

  test('sends changes as JSON', async () => {
    const request = vi.fn<ApiRequest>().mockResolvedValue({ data: undefined });
    await open(request).send('POST', '/v1/me/library/playlists', { attributes: { name: 'Mix' } });
    expect(request).toHaveBeenCalledWith('/v1/me/library/playlists', undefined, {
      fetchOptions: {
        method: 'POST',
        body: '{"attributes":{"name":"Mix"}}',
        headers: { 'Content-Type': 'application/json' },
      },
    });
  });

  test('loads a long list completely, in order, a few pages at a time', async () => {
    const { request, requests } = pagedLibrary(1_234);
    let active = 0;
    let busiest = 0;
    const progress: number[] = [];
    const counted: ApiRequest = async (...parameters) => {
      active += 1;
      busiest = Math.max(busiest, active);
      try {
        return await request(...parameters);
      } finally {
        active -= 1;
      }
    };
    const items = await open(counted).all('/v1/me/library/songs', { onProgress: (loaded) => progress.push(loaded) });

    expect(items.map((item) => item.id)).toEqual(Array.from({ length: 1_234 }, (_, index) => String(index)));
    expect(requests).toHaveLength(13);
    expect(busiest).toBeLessThanOrEqual(4);
    expect(progress.at(-1)).toBe(1_234);
  });

  test('follows “next” links when Apple gives no total', async () => {
    const { request } = pagedLibrary(250, { withTotal: false });
    expect(await open(request).all('/v1/me/library/songs')).toHaveLength(250);
  });

  test('stops loading when told to', async () => {
    const { request, requests } = pagedLibrary(5_000);
    const controller = new AbortController();
    const loading = open(request).all('/v1/me/library/songs', {
      signal: controller.signal,
      onProgress: (loaded) => {
        if (loaded >= 300) controller.abort();
      },
    });
    await expect(loading).rejects.toThrow();
    expect(requests.length).toBeLessThan(20);
  });

  test('returns an empty list for an empty library', async () => {
    const { request } = pagedLibrary(0);
    expect(await open(request).all('/v1/me/library/songs')).toEqual([]);
  });
});
