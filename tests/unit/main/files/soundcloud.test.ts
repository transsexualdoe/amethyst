import { expect, test, vi } from 'vitest';
import { nameFrom, SoundCloud, soundCloudId } from '../../../../src/main/files/soundcloud';

const answer = (overrides: object = {}) => ({
  title: 'Paper Lanterns - Glass Harbour by gull',
  author_name: 'gull',
  thumbnail_url: 'https://i1.sndcdn.com/artworks-abc-t500x500.jpg',
  description: 'Not needed',
  ...overrides,
});
const open = (body: unknown, status = 200) => {
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }));
  return { fetch, soundCloud: new SoundCloud({ fetch }) };
};

test('knows the number that downloads carry in their name', () => {
  expect(soundCloudId('D:\\Music\\gull - Glass Harbour [2082129306].m4a')).toBe('2082129306');
  expect(soundCloudId('D:\\Music\\gull - Glass Harbour [dQw4w9WgXcQ].m4a')).toBeUndefined();
  expect(soundCloudId('D:\\Music\\Glass Harbour [2019].m4a')).toBeUndefined();
  expect(soundCloudId('D:\\Music\\[2082129306] Glass Harbour.m4a')).toBeUndefined();
});

test('asks about the number and nothing else', async () => {
  const { fetch, soundCloud } = open(answer());
  expect(await soundCloud.find('2082129306')).toEqual({
    title: 'Paper Lanterns - Glass Harbour',
    uploader: 'gull',
    artworkUrl: 'https://i1.sndcdn.com/artworks-abc-t500x500.jpg',
  });
  const url = new URL(fetch.mock.calls[0]![0]);
  expect(url.origin + url.pathname).toBe('https://soundcloud.com/oembed');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    format: 'json',
    url: 'https://api.soundcloud.com/tracks/2082129306',
  });
  expect(fetch.mock.calls[0]![1]).toMatchObject({ credentials: 'omit' });
});

test('takes pictures only from SoundCloud, and not its empty ones', async () => {
  for (const thumbnail_url of [
    'https://soundcloud.com/images/fb_placeholder.png',
    'https://a1.sndcdn.com/images/default_avatar_large.png',
    'https://sndcdn.com.example.com/artworks-abc-t500x500.jpg',
    'http://i1.sndcdn.com/artworks-abc-t500x500.jpg',
    null,
  ]) {
    expect(await open(answer({ thumbnail_url })).soundCloud.find('12345')).toEqual({
      title: 'Paper Lanterns - Glass Harbour',
      uploader: 'gull',
    });
  }
});

test('finds nothing when the song is gone or private, and fails when SoundCloud is busy', async () => {
  expect(await open({}, 404).soundCloud.find('12345')).toBeNull();
  expect(await open({}, 403).soundCloud.find('12345')).toBeNull();
  await expect(open({}, 429).soundCloud.find('12345')).rejects.toThrow('429');
  await expect(open({}, 503).soundCloud.find('12345')).rejects.toThrow('503');
});

test('tells the artist from the uploader', () => {
  expect(nameFrom('Paper Lanterns - Glass Harbour', 'gull')).toEqual({ title: 'Glass Harbour', artist: 'Paper Lanterns' });
  expect(nameFrom('Glass Harbour (Slowed)', 'gull')).toEqual({ title: 'Glass Harbour (Slowed)', artist: 'gull' });
  expect(nameFrom('Glass Harbour - Paper Lanterns', 'Paper Lanterns')).toEqual({
    title: 'Glass Harbour',
    artist: 'Paper Lanterns',
  });
  expect(nameFrom('Paper Lanterns – Glass Harbour - Live', 'gull')).toEqual({
    title: 'Glass Harbour - Live',
    artist: 'Paper Lanterns',
  });
  expect(nameFrom('Paper Lanterns - Glass Harbour (Official Video)', 'gull')).toEqual({
    title: 'Glass Harbour',
    artist: 'Paper Lanterns',
  });
});

test('finds nothing when the answer lacks a name, which asking again would not change', async () => {
  expect(await open(answer({ title: ' ' })).soundCloud.find('12345')).toBeNull();
  expect(await open(answer({ author_name: '' })).soundCloud.find('12345')).toBeNull();
});
