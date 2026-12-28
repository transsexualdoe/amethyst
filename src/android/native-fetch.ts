import type { Host } from './host';

/** These may not have a body, not even an empty one. */
const WITHOUT_BODY = new Set([204, 205, 304]);

/**
 * `fetch` for sites that do not answer the pages of others. Android asks them,
 * and only those on its own short list.
 */
export function fetchThrough(host: Host) {
  return async (url: string, { method = 'GET', headers = {}, signal }: RequestInit = {}): Promise<Response> => {
    const answer = host.call<{ status: number; text: string }>('http.fetch', {
      url,
      method,
      headers: Object.fromEntries(new Headers(headers)),
    });
    const { status, text } = await (signal ? Promise.race([answer, whenAborted(signal)]) : answer);
    return new Response(method === 'HEAD' || WITHOUT_BODY.has(status) ? null : text, { status });
  };
}

function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
  });
}
