import { expect, test, vi } from 'vitest';
import { ItunesSearch } from '../../../../src/main/files/itunes';

const song = {
  wrapperType: 'track',
  trackName: 'Glass Harbour',
  artistName: 'The Paper Lanterns',
  collectionName: 'Tidewater',
  primaryGenreName: 'Alternative',
  trackTimeMillis: 200_400,
  trackNumber: 4,
  discNumber: 1,
  releaseDate: '2014-03-01T08:00:00Z',
  artworkUrl100: 'https://is1-ssl.mzstatic.com/image/a.jpg/100x100bb.jpg',
};
const answer = (results: unknown[], status = 200) => new Response(JSON.stringify({ results }), { status });

test('asks for songs, and sends only the words and the country', async () => {
  const fetch = vi.fn(async (_url: string) => answer([song]));
  const found = await new ItunesSearch({ fetch, country: 'CZ' }).search('paper & lanterns');
  const url = new URL(fetch.mock.calls[0]![0]);
  expect(url.origin + url.pathname).toBe('https://itunes.apple.com/search');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    term: 'paper & lanterns',
    country: 'CZ',
    lang: 'en_us',
    media: 'music',
    entity: 'song',
    limit: '50',
  });
  expect(found).toEqual([
    {
      title: 'Glass Harbour',
      artist: 'The Paper Lanterns',
      album: 'Tidewater',
      genre: 'Alternative',
      durationMs: 200_400,
      trackNumber: 4,
      discNumber: 1,
      releaseDate: '2014-03-01',
      artworkUrl: 'https://is1-ssl.mzstatic.com/image/a.jpg/{w}x{h}bb.jpg',
    },
  ]);
});

test('skips what it does not understand, and pictures from elsewhere', async () => {
  const fetch = async () => answer([{ trackName: 5 }, null, { ...song, artworkUrl100: 'https://example.com/100x100bb.jpg' }]);
  const found = await new ItunesSearch({ fetch, country: 'US' }).search('x');
  expect(found).toHaveLength(1);
  expect(found[0]).not.toHaveProperty('artworkUrl');
});

test('uses the American shop where Apple has none', async () => {
  const fetch = vi.fn(async (url: string) => (url.includes('country=US') ? answer([song]) : answer([], 400)));
  const itunes = new ItunesSearch({ fetch, country: 'XX' });
  expect(await itunes.search('x')).toHaveLength(1);
  await itunes.search('y');
  expect(fetch).toHaveBeenCalledTimes(3);
});

test('finds nothing when Apple does not understand the words', async () => {
  expect(await new ItunesSearch({ fetch: async () => answer([], 400), country: 'CZ' }).search('?')).toEqual([]);
});

test('fails when Apple is busy, so that the song is tried again', async () => {
  await expect(new ItunesSearch({ fetch: async () => answer([], 403), country: 'US' }).search('x')).rejects.toThrow('403');
});
