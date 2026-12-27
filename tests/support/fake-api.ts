import { AppleMusicApi, type ApiRequest } from '../../src/renderer/src/musickit/api';

type Answer = unknown | ((parameters: Record<string, unknown>) => unknown);

export interface SentRequest {
  method: string;
  path: string;
  parameters: Record<string, unknown>;
  body?: unknown;
}

export function apiError(status: number, reason: string): Error {
  return Object.assign(new Error(reason), { reason, data: { status } });
}

/**
 * The real API client on top of canned answers. Paths without an answer get a
 * 404, which is also what Apple sends for an empty relationship.
 */
export function fakeApi(answers: Record<string, Answer>) {
  const requests: SentRequest[] = [];
  const request: ApiRequest = async (path, parameters = {}, options) => {
    const { method = 'GET', body } = options?.fetchOptions ?? {};
    requests.push({ method, path, parameters, ...(body && { body: JSON.parse(body) as unknown }) });
    const answer = answers[method === 'GET' ? path : `${method} ${path}`];
    if (answer === undefined) throw apiError(404, 'NOT_FOUND');
    const data = typeof answer === 'function' ? (answer as (p: object) => unknown)(parameters) : answer;
    if (data instanceof Error) throw data;
    return { data };
  };
  return { api: new AppleMusicApi({ request, retryDelayMs: 1 }), requests, answers };
}

export const resource = (type: string, id: string, attributes: object = {}, extra: object = {}) => ({
  id,
  type,
  attributes,
  ...extra,
});

export const songResource = (id: string, name: string, attributes: object = {}) =>
  resource('songs', id, {
    name,
    artistName: 'The Paper Lanterns',
    albumName: 'Tidewater',
    durationInMillis: 200_000,
    playParams: { id, kind: 'song' },
    ...attributes,
  });
