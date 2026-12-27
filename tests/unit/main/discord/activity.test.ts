import { describe, expect, test } from 'vitest';
import type { PlaybackSnapshot } from '@shared/presence';
import { buildActivity } from '../../../../src/main/discord/activity';

const NOW = 1_800_000_000_000;
const playing: PlaybackSnapshot = {
  title: 'Glass Harbour',
  artist: 'The Paper Lanterns',
  album: 'Tidewater',
  artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/a/512x512bb.jpg',
  trackUrl: 'https://music.apple.com/us/song/1',
  durationMs: 200_000,
  positionMs: 50_000,
  isPlaying: true,
  capturedAt: NOW - 1_000,
};

describe('buildActivity', () => {
  test('shows the song as something being listened to, with a time bar', () => {
    expect(buildActivity(playing, NOW)).toEqual({
      type: 2,
      statusDisplayType: 2,
      details: 'Glass Harbour',
      detailsUrl: 'https://music.apple.com/us/song/1',
      state: 'The Paper Lanterns',
      largeImageKey: 'https://is1-ssl.mzstatic.com/image/thumb/a/512x512bb.jpg',
      largeImageText: 'Tidewater',
      startTimestamp: NOW - 1_000 - 50_000,
      endTimestamp: NOW - 1_000 - 50_000 + 200_000,
    });
  });

  test('says so when paused, and stops the clock', () => {
    const activity = buildActivity({ ...playing, isPlaying: false }, NOW);
    expect(activity?.state).toBe('Paused • The Paper Lanterns');
    expect(activity).not.toHaveProperty('startTimestamp');
    expect(activity).not.toHaveProperty('endTimestamp');
  });

  test('counts up without an end for radio', () => {
    const activity = buildActivity({ ...playing, durationMs: 0 }, NOW);
    expect(activity?.startTimestamp).toBe(NOW - 51_000);
    expect(activity).not.toHaveProperty('endTimestamp');
  });

  test('drops the clock when the song should already have ended', () => {
    const activity = buildActivity({ ...playing, capturedAt: NOW - 3_600_000 }, NOW);
    expect(activity).not.toHaveProperty('startTimestamp');
    expect(activity).not.toHaveProperty('endTimestamp');
  });

  test('pads names shorter than the two characters Discord requires', () => {
    const activity = buildActivity({ ...playing, title: '7', artist: 'M', album: 'X' }, NOW);
    for (const text of [activity?.details, activity?.state, activity?.largeImageText]) {
      expect(text).toHaveLength(2);
    }
    expect(activity?.details?.startsWith('7')).toBe(true);
  });

  test('shortens long names to 128 characters without cutting an emoji in half', () => {
    const details = buildActivity({ ...playing, title: '🎵'.repeat(100) }, NOW)?.details ?? '';
    expect(details.length).toBeLessThanOrEqual(128);
    expect(details.endsWith('…')).toBe(true);
    expect(details).toBe(details.toWellFormed());
  });

  test('leaves out what is unknown instead of sending empty text', () => {
    const activity = buildActivity(
      { ...playing, artist: '', album: '', artworkUrl: undefined, trackUrl: undefined },
      NOW,
    );
    expect(Object.keys(activity ?? {}).sort()).toEqual(
      ['details', 'endTimestamp', 'startTimestamp', 'statusDisplayType', 'type'].sort(),
    );
    expect(buildActivity({ ...playing, artist: '', isPlaying: false }, NOW)?.state).toBe('Paused');
  });

  test.each([
    ['a local address', 'blob:http://amethyst.localhost/1'],
    ['an insecure address', 'http://example.com/a.jpg'],
    ['one too long for Discord', `https://example.com/${'a'.repeat(300)}`],
  ])('ignores artwork with %s', (_name, artworkUrl) => {
    expect(buildActivity({ ...playing, artworkUrl }, NOW)).not.toHaveProperty('largeImageKey');
  });

  test('is empty when nothing is playing', () => {
    expect(buildActivity(null, NOW)).toBeNull();
  });
});
