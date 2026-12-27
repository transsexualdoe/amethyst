import { expect, test, vi } from 'vitest';
import { MusicBrainz } from '../../../../src/main/files/musicbrainz';
import { track } from '../../../support/tracks';

const release = (id: string, title: string, type = 'Album', secondary: string[] = []) => ({
  title,
  status: 'Official',
  'release-group': { id: `00000000-0000-4000-8000-00000000000${id}`, 'primary-type': type, 'secondary-types': secondary },
});
const recording = (title: string, artist: string, releases: object[], length: number | null = 200_000) => ({
  title,
  length,
  'artist-credit': [{ name: artist }],
  releases,
});
const addressOf = (id: string) => `https://coverartarchive.org/release-group/00000000-0000-4000-8000-00000000000${id}/front-500`;

/** Answers with these recordings, and has covers for these releases. */
function open(recordings: object[], covers: string[], status = 200) {
  const fetch = vi.fn(async (url: string, _init?: RequestInit) =>
    new URL(url).hostname === 'musicbrainz.org'
      ? new Response(JSON.stringify({ recordings }), { status })
      : new Response(null, { status: covers.some((id) => url === addressOf(id)) ? 200 : 404 }),
  );
  const wait = vi.fn(async (_milliseconds: number) => undefined);
  return { fetch, wait, archive: new MusicBrainz({ fetch, version: '1.2.3', wait }) };
}
const song = track('Glass Harbour (Live Remix) [HQ]', { artist: 'Paper Lanterns & Gull', album: '' });

test('asks for the title and artist, and says which app is asking', async () => {
  const { fetch, archive } = open([recording('Glass Harbour', 'Paper Lanterns', [release('1', 'Tidewater')])], ['1']);
  expect(await archive.findCover(song)).toBe(addressOf('1'));
  const [address, init] = fetch.mock.calls[0]!;
  const { searchParams } = new URL(address);
  expect(searchParams.get('query')).toBe('recording:"glass harbour" AND artist:(paper lanterns gull)');
  expect([...searchParams.keys()].sort()).toEqual(['fmt', 'limit', 'query']);
  expect(init).toMatchObject({ credentials: 'omit', headers: { 'User-Agent': 'Amethyst/1.2.3 (desktop music player)' } });
});

test('keeps apostrophes, and nothing that would be a command', async () => {
  const { fetch, archive } = open([], []);
  await archive.findCover({ ...song, title: 'Don’t “Stop” NOT\\ (Live)', artist: 'AC/DC OR Gull:*' });
  expect(new URL(fetch.mock.calls[0]![0]).searchParams.get('query')).toBe("recording:\"don't stop not\" AND artist:(ac dc or gull)");
});

test('asks again after a moment when the service is busy, which it often is', async () => {
  const { fetch, wait, archive } = open([recording('Glass Harbour', 'Paper Lanterns', [release('1', 'Tidewater')])], ['1']);
  fetch.mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(new Response('', { status: 503 }));
  expect(await archive.findCover(song)).toBe(addressOf('1'));
  expect(wait.mock.calls.flat()).toEqual([2_500, 2_500]);
});

test('takes only the same song by the same artist', async () => {
  const others = [
    recording('Glass Harbour', 'Someone Else', [release('1', 'Tidewater')]),
    recording('Glass Harbours', 'Paper Lanterns', [release('1', 'Tidewater')]),
  ];
  expect(await open(others, ['1']).archive.findCover(song)).toBeNull();
});

test('prefers the album of the song, then real albums to concerts and collections', async () => {
  const recordings = [
    recording('Glass Harbour', 'Paper Lanterns', [release('1', 'On Stage', 'Album', ['Live']), release('2', 'Hits', 'Album', ['Compilation'])]),
    recording('Glass Harbour', 'Paper Lanterns', [release('3', 'Tidewater')]),
  ];
  const all = ['1', '2', '3'];
  expect(await open(recordings, all).archive.findCover(song)).toBe(addressOf('3'));
  expect(await open(recordings, all).archive.findCover({ ...song, album: 'Hits (Deluxe Edition)' })).toBe(addressOf('2'));
});

test('tries the next release when one has no cover, but not endlessly', async () => {
  const releases = ['1', '2', '3', '4', '5'].map((id) => release(id, `Album ${id}`));
  const { archive } = open([recording('Glass Harbour', 'Paper Lanterns', releases)], ['2']);
  expect(await archive.findCover(song)).toBe(addressOf('2'));
  const none = open([recording('Glass Harbour', 'Paper Lanterns', releases)], []);
  expect(await none.archive.findCover(song)).toBeNull();
  expect(none.fetch).toHaveBeenCalledTimes(4);
});

test('asks nothing without an artist, and fails while the service is busy', async () => {
  const { fetch, archive } = open([], []);
  expect(await archive.findCover({ ...song, artist: 'Unknown Artist' })).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  const busy = open([], [], 503);
  await expect(busy.archive.findCover(song)).rejects.toThrow('503');
  expect(busy.fetch).toHaveBeenCalledTimes(5);
  expect(await open([], [], 400).archive.findCover(song)).toBeNull();
});
