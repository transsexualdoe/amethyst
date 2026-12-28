import { describe, expect, test } from 'vitest';
import { Host } from '../../../src/android/host';
import { fetchThrough } from '../../../src/android/native-fetch';
import { FakePhone } from '../../support/fake-phone';

describe('asking other sites through Android', () => {
  test('sends the question and the headers, and gives the answer', async () => {
    const phone = new FakePhone();
    phone.answers['http.fetch'] = () => ({ status: 200, text: '{"a":1}' });
    const fetch = fetchThrough(new Host(phone.port));
    const response = await fetch('https://musicbrainz.org/x', { headers: { 'User-Agent': 'Amethyst' } });
    expect(await response.json()).toEqual({ a: 1 });
    expect(phone.called('http.fetch')).toEqual([
      { url: 'https://musicbrainz.org/x', method: 'GET', headers: { 'user-agent': 'Amethyst' } },
    ]);
  });

  test('understands answers without a body', async () => {
    const phone = new FakePhone();
    phone.answers['http.fetch'] = ({ method }) => ({ status: method === 'HEAD' ? 404 : 204, text: '' });
    const fetch = fetchThrough(new Host(phone.port));
    expect(await fetch('https://coverartarchive.org/x', { method: 'HEAD' })).toMatchObject({ ok: false, status: 404 });
    expect((await fetch('https://coverartarchive.org/x')).status).toBe(204);
  });

  test('gives up when it takes too long', async () => {
    const phone = new FakePhone();
    phone.port.postMessage = () => undefined;
    const fetch = fetchThrough(new Host(phone.port));
    await expect(fetch('https://itunes.apple.com/search', { signal: AbortSignal.timeout(20) })).rejects.toThrow();
  });
});
