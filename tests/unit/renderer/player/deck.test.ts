import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Station } from '@/musickit/collections';
import type { MusicError } from '@/musickit/errors';
import { PlayerController } from '@/musickit/player';
import { Deck } from '@/player/deck';
import { WebEngine } from '@/player/web-engine';
import type { WebPlayerCommand, WebPlayerState } from '@shared/web-player';
import { FakeMusicKitInstance, fakeMusicKit } from '../../../support/fake-musickit';
import { track } from '../../../support/tracks';

let kit: Record<'apple' | 'files', FakeMusicKitInstance>;
let engines: { apple: PlayerController; files: PlayerController; web: WebEngine };
let sent: WebPlayerCommand[];
let deck: Deck;

beforeEach(() => {
  vi.useFakeTimers({ now: 100_000 });
  sent = [];
  kit = { apple: new FakeMusicKitInstance(), files: new FakeMusicKitInstance() };
  engines = { apple: new PlayerController(), files: new PlayerController(), web: new WebEngine({ send: (command) => sent.push(command) }) };
  for (const name of ['apple', 'files'] as const) {
    kit[name].isAuthorized = true;
    engines[name].attach(kit[name], fakeMusicKit(kit[name]));
  }
  deck = new Deck(engines);
});
afterEach(() => vi.useRealTimers());

const settle = (milliseconds = 200) => vi.advanceTimersByTimeAsync(milliseconds);
const file = (title: string) => track(title, { id: `file:${title}`, source: 'file' });
const apple = (title: string) => track(title);
const page = (overrides: Partial<WebPlayerState> = {}): WebPlayerState => ({
  status: 'playing',
  track: track('Web', { id: '1', source: 'catalog' }),
  isPreview: false,
  seconds: 10,
  durationMs: 200_000,
  volume: 1,
  shuffle: false,
  repeat: 'off',
  capturedAt: Date.now(),
  ...overrides,
});
const title = () => deck.snapshot.current?.track.title;
/** Lets time pass until an answer is there. */
const start = async <T>(answer: Promise<T>): Promise<T> => {
  await settle();
  return answer;
};

describe('one at a time', () => {
  test('a file stops Apple Music, and the other way round', async () => {
    void deck.playTracks([apple('A')]);
    await settle();
    expect(title()).toBe('A');
    void deck.playTracks([file('F')]);
    await settle();
    expect(title()).toBe('F');
    expect(kit.apple.nowPlayingItem).toBeUndefined();
    expect(kit.files.playbackState).toBe(2);
    void deck.playTracks([apple('B')]);
    await settle();
    expect(title()).toBe('B');
    expect(kit.files.nowPlayingItem).toBeUndefined();
  });

  test('a song started on Apple’s page stops a file', async () => {
    void deck.playTracks([file('F')]);
    await settle(3_000);
    engines.web.update(page());
    await settle();
    expect(title()).toBe('Web');
    expect(kit.files.nowPlayingItem).toBeUndefined();
    await deck.toggle();
    expect(sent.at(-1)).toEqual({ type: 'pause' });
  });

  test('a file pauses Apple’s page, whatever its late readings say', async () => {
    engines.web.update(page());
    expect(title()).toBe('Web');
    void deck.playTracks([file('F')]);
    expect(sent.at(-1)).toEqual({ type: 'pause' });
    await settle(100);
    engines.web.update(page());
    expect(title()).toBe('F');
    await settle(100);
    engines.web.update(page({ status: 'paused' }));
    await settle(3_000);
    expect(title()).toBe('F');
    expect(kit.files.playbackState).toBe(2);
    engines.web.update(page());
    expect(title(), 'pressed play on the page again').toBe('Web');
  });

  test('pauses a page that was still loading when a file took over', async () => {
    engines.web.update(page({ status: 'loading' }));
    void deck.playTracks([file('F')]);
    await settle(1_000);
    sent = [];
    engines.web.update(page());
    expect(sent).toEqual([{ type: 'pause' }]);
    expect(title()).toBe('F');
  });

  test('a paused song on the page does not take over', async () => {
    void deck.playTracks([file('F')]);
    await settle();
    engines.web.update(page({ status: 'paused' }));
    expect(title()).toBe('F');
  });

  test('goes on playing when the next choice cannot be played', async () => {
    void deck.playTracks([file('F')]);
    await settle();
    engines.apple.detach();
    const problem = await deck.playTracks([apple('A')]).catch((error: MusicError) => error.code);
    expect(problem).toBe('not-connected');
    expect(title()).toBe('F');
    expect(kit.files.playbackState).toBe(2);
  });
});

describe('queues', () => {
  test('a mixed list plays the songs that go with the chosen one', async () => {
    void deck.playTracks([file('F1'), apple('A1'), file('F2'), apple('A2')], { startIndex: 3 });
    await settle();
    expect(deck.snapshot.entries.map((entry) => entry.track.title)).toEqual(['A1', 'A2']);
    expect(title()).toBe('A2');
  });

  test('adds songs only to a queue of the same kind', async () => {
    void deck.playTracks([file('F1')]);
    await settle();
    await deck.playLater([file('F2')]);
    expect(deck.snapshot.entries).toHaveLength(2);
    await expect(deck.playNext([apple('A')])).rejects.toMatchObject({ code: 'mixed-queue' });
    engines.web.update(page());
    await expect(deck.playLater([file('F3')])).rejects.toMatchObject({ code: 'mixed-queue' });
  });

  test('says how many songs were added', async () => {
    expect(await start(deck.playLater([file('F1'), apple('A1'), file('F2')]))).toBe(2);
    expect(await start(deck.playNext([file('F3'), apple('A2')]))).toBe(1);
    expect(deck.snapshot.entries).toHaveLength(3);
  });

  test('starts a queue when nothing is on', async () => {
    void deck.playNext([file('F')]);
    await settle();
    expect(title()).toBe('F');
  });

  test('plays stations through Apple Music', async () => {
    void deck.playTracks([file('F')]);
    await settle();
    const station: Station = { kind: 'station', id: 'ra.1', source: 'catalog', title: 'Nightline', live: true };
    void deck.playStation(station);
    await settle();
    expect(deck.snapshot).toMatchObject({ mode: 'station', stationTitle: 'Nightline' });
  });
});

describe('volume and modes', () => {
  test('are the same whatever plays', async () => {
    deck.setVolume(0.3);
    deck.setMuted(true);
    deck.setRepeat('all');
    deck.setShuffle(true);
    for (const { snapshot } of [engines.apple, engines.files]) {
      expect(snapshot).toMatchObject({ volume: 0.3, muted: true, repeat: 'all', shuffle: true });
    }
    expect(engines.web.snapshot).toMatchObject({ volume: 0.3, muted: true });
  });

  test('shuffle stays the same for the next engine when a list was started with it', async () => {
    void deck.playTracks([file('F1'), file('F2')], { shuffle: true });
    await settle();
    expect(deck.snapshot.shuffle).toBe(true);
    void deck.playTracks([apple('A1'), apple('A2')]);
    await settle();
    expect(title()).toMatch(/^A/);
    expect(deck.snapshot.shuffle).toBe(true);
    void deck.playTracks([apple('A1'), apple('A2')], { shuffle: false });
    await settle();
    expect(engines.files.snapshot.shuffle).toBe(false);
  });

  test('a volume set on Apple’s page counts everywhere', async () => {
    engines.web.update(page());
    await settle(1_000);
    engines.web.update(page({ volume: 0.2 }));
    expect(deck.snapshot.volume).toBe(0.2);
    expect(engines.files.snapshot.volume).toBe(0.2);
    engines.web.update(page({ volume: 0 }));
    expect(deck.snapshot.muted).toBe(true);
    expect(engines.files.snapshot.muted).toBe(true);
  });

  test('shuffle and repeat go to Apple’s page only while it plays, which keeps its own', async () => {
    deck.setShuffle(true);
    expect(sent).toEqual([]);
    engines.web.update(page());
    sent = [];
    deck.setRepeat('one');
    expect(sent).toEqual([{ type: 'repeat', mode: 'one' }]);
    expect(engines.files.snapshot.repeat).toBe('off');
  });
});

test('goes back to the other engines when the web player is turned off', async () => {
  engines.web.update(page());
  engines.web.update(null);
  deck.leaveWeb();
  expect(deck.snapshot).toMatchObject({ status: 'idle', mode: 'songs' });
  deck.setShuffle(true);
  expect(deck.snapshot.shuffle).toBe(true);
  void deck.playTracks([file('F')]);
  await settle();
  deck.leaveWeb();
  expect(title()).toBe('F');
});

test('passes on errors and seeks', async () => {
  const errors: string[] = [];
  const seeks: number[] = [];
  deck.onError((error) => errors.push(error.code));
  deck.onSeek((seconds) => seeks.push(seconds));
  void deck.playTracks([file('F')]);
  await settle();
  void deck.seek(20);
  await settle();
  kit.files.emit('mediaPlaybackError', { reason: 'NETWORK_ERROR' });
  expect(seeks).toEqual([20]);
  expect(errors).toEqual(['offline']);
  expect(deck.currentTime()).toBe(20);
});
