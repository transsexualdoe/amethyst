import { describe, expect, test } from 'vitest';
import type { PlaybackSnapshot } from '@shared/presence';
import { PresencePublisher } from '@/lib/presence-publisher';
import type { PlayerSnapshot } from '@/musickit/player';
import { track } from '../../../support/tracks';

function player(overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  return {
    status: 'playing',
    mode: 'songs',
    current: { key: 'q1', track: track('Glass Harbour', { artist: 'The Paper Lanterns', album: 'Tidewater' }) },
    entries: [],
    position: 0,
    durationMs: 200_000,
    isPreview: false,
    shuffle: false,
    repeat: 'off',
    volume: 1,
    muted: false,
    ...overrides,
  };
}

function open() {
  const sent: (PlaybackSnapshot | null)[] = [];
  const publisher = new PresencePublisher((snapshot) => sent.push(snapshot));
  return { sent, publisher };
}

describe('PresencePublisher', () => {
  test('describes the song with artwork and position', () => {
    const { sent, publisher } = open();
    const artwork = { url: 'https://is1-ssl.mzstatic.com/a/{w}x{h}bb.jpg', width: 3000, height: 3000 };
    const current = {
      key: 'q1',
      track: track('Glass Harbour', { artwork, url: 'https://music.apple.com/us/song/1' }),
    };
    publisher.update(player({ current }), 12.5, 1_000_000);
    expect(sent).toEqual([
      {
        title: 'Glass Harbour',
        artist: 'Artist',
        album: 'Album',
        artworkUrl: 'https://is1-ssl.mzstatic.com/a/512x512bb.jpg',
        trackUrl: 'https://music.apple.com/us/song/1',
        durationMs: 200_000,
        positionMs: 12_500,
        isPlaying: true,
        capturedAt: 1_000_000,
      },
    ]);
  });

  test('stays quiet while the song simply plays on', () => {
    const { sent, publisher } = open();
    for (let second = 0; second < 60; second += 1) publisher.update(player(), second, 1_000 * second);
    expect(sent).toHaveLength(1);
  });

  test('reports pausing, resuming, seeking and the next song', () => {
    const { sent, publisher } = open();
    publisher.update(player(), 0, 0);
    publisher.update(player({ status: 'paused' }), 10, 10_000);
    publisher.update(player({ status: 'paused' }), 10, 20_000);
    publisher.update(player(), 10, 30_000);
    publisher.update(player(), 90, 31_000);
    publisher.update(player({ current: { key: 'q2', track: track('Next') } }), 0, 32_000);
    expect(sent.map((snapshot) => [snapshot?.title, snapshot?.isPlaying, snapshot?.positionMs])).toEqual([
      ['Glass Harbour', true, 0],
      ['Glass Harbour', false, 10_000],
      ['Glass Harbour', true, 10_000],
      ['Glass Harbour', true, 90_000],
      ['Next', true, 0],
    ]);
  });

  test('corrects the time after a long stall, but ignores small differences', () => {
    const { sent, publisher } = open();
    publisher.update(player(), 0, 0);
    publisher.update(player(), 9, 10_000);
    expect(sent).toHaveLength(1);
    publisher.update(player(), 9, 14_000);
    expect(sent).toHaveLength(2);
  });

  test('waits for a song to start instead of announcing it while it loads', () => {
    const { sent, publisher } = open();
    publisher.update(player({ status: 'loading' }), 0, 0);
    expect(sent).toEqual([]);
    publisher.update(player(), 0, 900);
    expect(sent).toHaveLength(1);
  });

  test('clears the status once when the music stops', () => {
    const { sent, publisher } = open();
    publisher.update(player(), 0, 0);
    publisher.update(player({ status: 'idle', current: null }), 0, 1);
    publisher.update(player({ status: 'idle', current: null }), 0, 2);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toBeNull();
  });
});

test('keeps the covers of files on this PC to itself, and still says what is playing', () => {
  const sent: (PlaybackSnapshot | null)[] = [];
  const artwork = { url: 'amethyst-files://cover/1?size={w}' };
  const current = { key: 'q1', track: track('Mine', { source: 'file', artwork }) };
  new PresencePublisher((snapshot) => sent.push(snapshot)).update(
    { status: 'playing', current, durationMs: 1_000 } as PlayerSnapshot,
    0,
    0,
  );
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatchObject({ title: 'Mine' });
  expect(sent[0]).not.toHaveProperty('artworkUrl');
});

test('says so when the details of the song are found while it plays', () => {
  const { sent, publisher } = open();
  publisher.update(player({ current: { key: 'q1', track: track('Mine', { artist: 'Unknown Artist' }) } }), 1, 1_000);
  publisher.update(player({ current: { key: 'q1', track: track('Mine', { artist: 'Juniper Static' }) } }), 2, 2_000);
  expect(sent.map((snapshot) => snapshot?.artist)).toEqual(['Unknown Artist', 'Juniper Static']);
});
