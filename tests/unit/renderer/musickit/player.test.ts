import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Track } from '@shared/track';
import type { Station } from '@/musickit/collections';
import { MusicError } from '@/musickit/errors';
import { PlayerController, type PlayerSnapshot } from '@/musickit/player';
import { fakeMusicKit, FakeMusicKitInstance } from '../../../support/fake-musickit';

function song(title: string, overrides: Partial<Track> = {}): Track {
  const id = `id-${title}`;
  return {
    id,
    source: 'catalog',
    title,
    artist: 'Artist',
    album: 'Album',
    durationMs: 200_000,
    explicit: false,
    playParams: { id, kind: 'song' },
    previewUrl: `https://example.com/${title}.m4a`,
    ...overrides,
  };
}

const songs = (titles: string) => [...titles].map((title) => song(title));
const settle = () => new Promise((resolve) => setTimeout(resolve, 80));

function open(options: { random?: () => number } = {}) {
  const instance = new FakeMusicKitInstance();
  instance.isAuthorized = true;
  const player = new PlayerController(options);
  player.attach(instance, fakeMusicKit(instance));
  const history: PlayerSnapshot[] = [];
  player.subscribe((snapshot) => history.push(snapshot));
  const titles = () => player.snapshot.entries.map((entry) => entry.track.title).join('');
  const now = () => player.snapshot.current?.track.title ?? null;
  /** The titles after the current song, as the Up Next list shows them. */
  const upNext = () =>
    player.snapshot.entries
      .slice(player.snapshot.position + 1)
      .map((entry) => entry.track.title)
      .join('');
  const keyAt = (index: number) => player.snapshot.entries[index]!.key;
  return { instance, player, history, titles, now, upNext, keyAt };
}

afterEach(() => vi.restoreAllMocks());

describe('starting playback', () => {
  test('queues the whole list and starts at the chosen song', async () => {
    const { instance, player, titles, now } = open();
    await player.playTracks(songs('ABCDE'), { startIndex: 2 });
    expect(titles()).toBe('ABCDE');
    expect(now()).toBe('C');
    expect(player.snapshot).toMatchObject({ status: 'playing', position: 2, durationMs: 200_000, mode: 'songs' });
    // Handing MusicKit bare IDs for a long list would make it fetch every song.
    expect(instance.calls.filter((call) => call.startsWith('setQueue'))).toEqual(['setQueue 1']);
  });

  test('leaves out songs Apple will not stream, and starts at the next one', async () => {
    const { player, titles, now } = open();
    const list = songs('ABCD');
    list[1] = song('B', { playParams: undefined });
    await player.playTracks(list, { startIndex: 1 });
    expect(titles()).toBe('ACD');
    expect(now()).toBe('C');
  });

  test('explains when nothing in the list can be played', async () => {
    const { player } = open();
    const attempt = player.playTracks([song('A', { playParams: undefined })], { startIndex: 0 });
    await expect(attempt).rejects.toBeInstanceOf(MusicError);
    await expect(attempt).rejects.toMatchObject({ code: 'unavailable' });
    expect(player.snapshot.status).toBe('idle');
  });

  test('signed out, plays previews and says which songs have none', async () => {
    const { instance, player } = open();
    instance.isAuthorized = false;
    await player.playTracks([song('A')], { startIndex: 0 });
    expect(player.snapshot).toMatchObject({ isPreview: true, durationMs: 30_000 });
    await expect(player.playTracks([song('B', { previewUrl: undefined })], { startIndex: 0 })).rejects.toMatchObject({
      code: 'sign-in-required',
    });
  });

  test('ends on the last choice when songs are picked in quick succession', async () => {
    const { player, titles, now } = open();
    await Promise.all([
      player.playTracks(songs('ABC'), { startIndex: 0 }),
      player.playTracks(songs('XYZ'), { startIndex: 1 }),
    ]);
    await settle();
    expect(titles()).toBe('XYZ');
    expect(now()).toBe('Y');
  });

  test('keeps very long lists to a size MusicKit handles well', async () => {
    const { player, now } = open();
    const many = Array.from({ length: 9_000 }, (_, index) => song(`#${index}`));
    await player.playTracks(many, { startIndex: 5_000 });
    expect(now()).toBe('#5000');
    expect(player.snapshot.entries.length).toBeLessThanOrEqual(2_000);
    expect(player.snapshot.position).toBeGreaterThan(0);
  });

  test('reports a failed start once, and returns to idle', async () => {
    const { instance, player } = open();
    const errors: MusicError[] = [];
    player.onError((error) => errors.push(error));
    instance.failure = Object.assign(new Error('nope'), { reason: 'MEDIA_LICENSE' });
    await expect(player.playTracks(songs('AB'), { startIndex: 0 })).rejects.toMatchObject({ code: 'drm' });
    await settle();
    expect(errors).toHaveLength(0);
    expect(player.snapshot.status).toBe('idle');
  });
});

describe('when songs fail', () => {
  const unavailable = Object.assign(new Error('gone'), { reason: 'CONTENT_UNAVAILABLE' });

  test('moves past a song Apple refuses instead of stopping', async () => {
    const { instance, player, now } = open();
    const errors: string[] = [];
    player.onError((error, track) => errors.push(`${track?.title} ${error.code}`));
    instance.refused.set('id-B', unavailable);
    await player.playTracks(songs('ABC'), { startIndex: 0 });
    await instance.finishSong();
    await settle();
    expect(now()).toBe('C');
    expect(player.snapshot.status).toBe('playing');
    expect(errors).toEqual(['B unavailable']);
  });

  test('“next” also moves past refused songs', async () => {
    const { instance, player, now } = open();
    instance.refused.set('id-B', unavailable).set('id-C', unavailable);
    await player.playTracks(songs('ABCD'), { startIndex: 0 });
    await player.next();
    expect(now()).toBe('D');
  });

  test('repeating all goes on at the top when the last song is refused', async () => {
    const { instance, player, now } = open();
    instance.refused.set('id-C', unavailable);
    player.setRepeat('all');
    await player.playTracks(songs('ABC'), { startIndex: 1 });
    await player.next();
    expect(now()).toBe('A');
    await player.next();
    await instance.finishSong();
    await settle();
    expect(now()).toBe('A');
    expect(player.snapshot.status).toBe('playing');
  });

  test('repeating all ends when every song is refused', async () => {
    const { instance, player } = open();
    player.setRepeat('all');
    await player.playTracks(songs('ABC'), { startIndex: 0 });
    instance.failure = unavailable;
    instance.calls.length = 0;
    await expect(player.next()).rejects.toMatchObject({ code: 'unavailable' });
    expect(instance.calls.filter((call) => call.startsWith('change'))).toHaveLength(3);
    expect(player.snapshot.status).toBe('idle');
  });

  test('repeating all does not go round for ever when songs start but then fail', async () => {
    const { instance, player } = open();
    player.setRepeat('all');
    let failures = 0;
    player.onError(() => (failures += 1));
    await player.playTracks(songs('AB'), { startIndex: 0 });
    for (let round = 0; round < 30 && player.snapshot.status !== 'idle'; round += 1) {
      await instance.stop();
      instance.emit('mediaPlaybackError', unavailable);
      await settle();
    }
    expect(player.snapshot.status).toBe('idle');
    expect(failures).toBeLessThanOrEqual(10);
  });

  test('gives up after several refusals in a row', async () => {
    const { instance, player } = open();
    await player.playTracks(songs('ABCDEFGHIJKLMN'), { startIndex: 0 });
    instance.failure = unavailable;
    instance.calls.length = 0;
    await expect(player.next()).rejects.toMatchObject({ code: 'unavailable' });
    expect(instance.calls.length).toBeLessThanOrEqual(6);
    expect(player.snapshot.status).toBe('idle');
  });

  test('reports a licence refused after playback seemed to start', async () => {
    const { instance, player } = open();
    const codes: string[] = [];
    player.onError((error) => codes.push(error.code));
    await player.playTracks(songs('AB'), { startIndex: 0 });
    await instance.stop();
    instance.emit('mediaPlaybackError', Object.assign(new Error('no key'), { reason: 'MEDIA_LICENSE' }));
    await settle();
    expect(codes).toEqual(['drm']);
    expect(player.snapshot).toMatchObject({ status: 'idle', current: null });
  });

  test('reports a failure that MusicKit announces without ever answering', async () => {
    const { instance, player } = open();
    await player.playTracks(songs('A'), { startIndex: 0 });
    await player.pause();
    instance.play = () => {
      instance.emit('mediaPlaybackError', Object.assign(new Error('no key'), { reason: 'MEDIA_KEY' }));
      return new Promise(() => undefined);
    };
    await expect(player.toggle()).rejects.toMatchObject({ code: 'drm' });
  });

  test('a stuck song does not block the next choice', async () => {
    const { instance, player, now } = open();
    const change = instance.changeToMediaAtIndex.bind(instance);
    instance.changeToMediaAtIndex = () => new Promise(() => undefined);
    void player.playTracks(songs('AB'), { startIndex: 0 });
    await settle();
    expect(player.snapshot).toMatchObject({ status: 'loading' });
    instance.changeToMediaAtIndex = change;
    await player.playTracks(songs('XY'), { startIndex: 0 });
    expect(now()).toBe('X');
  });
});

describe('moving through the queue', () => {
  test('shows the chosen song at once, before it has loaded', () => {
    const { player, now } = open();
    void player.playTracks(songs('ABC'), { startIndex: 1 });
    expect(now()).toBe('B');
    expect(player.snapshot).toMatchObject({ status: 'loading', position: 1 });
  });

  test('skipping quickly loads only the song it ends on', async () => {
    const { instance, player, now } = open();
    await player.playTracks(songs('ABCDEFG'), { startIndex: 0 });
    instance.calls.length = 0;
    await Promise.all([player.next(), player.next(), player.next(), player.next()]);
    expect(now()).toBe('E');
    expect(instance.calls).toEqual(['changeToMediaAtIndex 4']);
  });

  test('skipping right after choosing a list stays in that list', async () => {
    const { player, titles, now } = open();
    await player.playTracks(songs('ABC'), { startIndex: 0 });
    await Promise.all([player.playTracks(songs('XYZ'), { startIndex: 0 }), player.next()]);
    expect(titles()).toBe('XYZ');
    expect(now()).toBe('Y');
  });

  test('“next” leaves a repeated song, and wraps around when repeating all', async () => {
    const { player, now } = open();
    await player.playTracks(songs('AB'), { startIndex: 0 });
    player.setRepeat('one');
    await player.next();
    expect(now()).toBe('B');
    player.setRepeat('all');
    await player.next();
    expect(now()).toBe('A');
  });

  test('keeps repeating one song without showing an empty player', async () => {
    const { instance, player, history, now } = open();
    instance.gapMs = 60;
    await player.playTracks(songs('AB'), { startIndex: 0 });
    player.setRepeat('one');
    history.length = 0;
    await instance.finishSong();
    await settle();
    expect(now()).toBe('A');
    expect(history.every((snapshot) => snapshot.current !== null)).toBe(true);
  });

  test('never shows an empty player between songs', async () => {
    const { instance, player, history, now } = open();
    instance.gapMs = 60;
    await player.playTracks(songs('ABC'), { startIndex: 0 });
    history.length = 0;
    await instance.finishSong();
    await settle();
    expect(now()).toBe('B');
    expect(history.every((snapshot) => snapshot.current !== null && snapshot.status !== 'idle')).toBe(true);
  });

  test('returns to idle after the last song, and play starts again from the top', async () => {
    const { instance, player, now } = open();
    await player.playTracks(songs('AB'), { startIndex: 1 });
    await instance.finishSong();
    await settle();
    expect(player.snapshot).toMatchObject({ status: 'idle', current: null });
    await player.toggle();
    expect(now()).toBe('A');
  });

  test('skipping past the last song also ends playback', async () => {
    const { player } = open();
    await player.playTracks(songs('AB'), { startIndex: 1 });
    await player.next();
    expect(player.snapshot).toMatchObject({ status: 'idle', current: null });
  });

  test('“previous” restarts a song that has been playing for a while', async () => {
    const { instance, player, now } = open();
    await player.playTracks(songs('ABC'), { startIndex: 1 });
    instance.currentPlaybackTime = 12;
    await player.previous();
    expect(now()).toBe('B');
    expect(player.currentTime()).toBe(0);
    await player.previous();
    expect(now()).toBe('A');
  });

  test('jumps to a chosen row, even when that song is queued twice', async () => {
    const { player, keyAt } = open();
    await player.playTracks(songs('ABAC'), { startIndex: 0 });
    await player.jumpTo(keyAt(2));
    expect(player.snapshot.position).toBe(2);
  });

  test('pauses, resumes and reports seeking', async () => {
    const { player } = open();
    const seeks: number[] = [];
    player.onSeek((seconds) => seeks.push(seconds));
    await player.playTracks(songs('A'), { startIndex: 0 });
    await player.toggle();
    expect(player.snapshot.status).toBe('paused');
    await player.seek(42);
    expect(player.snapshot.status).toBe('paused');
    expect(seeks).toEqual([42]);
    await player.toggle();
    expect(player.snapshot.status).toBe('playing');
  });
});

describe('editing the queue', () => {
  test('plays songs next, in the order given', async () => {
    const { player, titles, now } = open();
    await player.playTracks(songs('ABC'), { startIndex: 0 });
    await player.playNext(songs('XY'));
    expect(titles()).toBe('AXYBC');
    expect(now()).toBe('A');
  });

  test('plays songs last', async () => {
    const { player, titles } = open();
    await player.playTracks(songs('ABC'), { startIndex: 1 });
    await player.playLater(songs('XY'));
    expect(titles()).toBe('ABCXY');
  });

  test('starts playing when songs are queued while nothing is on', async () => {
    const { player, now } = open();
    await player.playNext(songs('XY'));
    expect(now()).toBe('X');
    expect(player.snapshot.status).toBe('playing');
  });

  test('moves the row that was dragged when a song is queued twice', async () => {
    const { player, titles, keyAt, now } = open();
    await player.playTracks(songs('SABAC'), { startIndex: 0 });
    const secondA = keyAt(3);
    player.move(secondA, keyAt(1));
    expect(titles()).toBe('SAABC');
    expect(player.snapshot.entries[1]?.key).toBe(secondA);
    player.move(secondA, keyAt(4));
    expect(titles()).toBe('SABCA');
    expect(player.snapshot.entries[4]?.key).toBe(secondA);
    expect(now()).toBe('S');
  });

  test('changes the order in one step, so the list does not flicker', async () => {
    const { instance, player, keyAt } = open();
    await player.playTracks(songs('ABCDE'), { startIndex: 0 });
    const before = instance.queue.splices;
    player.move(keyAt(1), keyAt(4));
    expect(instance.queue.splices - before).toBe(1);
  });

  test('removes only the chosen rows, and leaves the playing song alone', async () => {
    const { player, titles, keyAt, now } = open();
    await player.playTracks(songs('SABAC'), { startIndex: 0 });
    player.remove([keyAt(3), keyAt(0)]);
    expect(titles()).toBe('SABC');
    expect(now()).toBe('S');
  });

  test('keeps the right song current when an earlier row is removed', async () => {
    const { player, keyAt, now } = open();
    await player.playTracks(songs('ABCD'), { startIndex: 2 });
    player.remove([keyAt(0)]);
    expect(now()).toBe('C');
    expect(player.snapshot.position).toBe(1);
  });

  test('clears what is coming up but not what is playing', async () => {
    const { player, titles, now } = open();
    await player.playTracks(songs('ABCD'), { startIndex: 1 });
    player.clearUpcoming();
    expect(titles()).toBe('AB');
    expect(now()).toBe('B');
    expect(player.snapshot.status).toBe('playing');
  });
});

describe('shuffle and repeat', () => {
  test('shuffles what is coming up and keeps every song, including repeats', async () => {
    const { player, titles, now } = open();
    await player.playTracks(songs('AABBCDEFGH'), { startIndex: 4 });
    player.setShuffle(true);
    expect(now()).toBe('C');
    expect(player.snapshot.position).toBe(0);
    expect([...titles()].sort().join('')).toBe('AABBCDEFGH');
    expect(player.snapshot.shuffle).toBe(true);
  });

  test('restores the exact order, including songs queued twice', async () => {
    const { player, titles, now } = open();
    await player.playTracks(songs('ABACBD'), { startIndex: 2 });
    const keys = player.snapshot.entries.map((entry) => entry.key);
    player.setShuffle(true);
    player.setShuffle(false);
    expect(titles()).toBe('ABACBD');
    expect(player.snapshot.entries.map((entry) => entry.key)).toEqual(keys);
    expect(now()).toBe('A');
    expect(player.snapshot.position).toBe(2);
  });

  test('keeps additions and removals made while shuffled', async () => {
    const { player, titles, upNext } = open();
    await player.playTracks(songs('ABCD'), { startIndex: 0 });
    player.setShuffle(true);
    await player.playNext(songs('X'));
    expect(upNext().startsWith('X')).toBe(true);
    const removed = player.snapshot.entries.find((entry) => entry.track.title === 'C');
    player.remove([removed!.key]);
    player.setShuffle(false);
    expect(titles()).toBe('AXBD');
  });

  test('a “Shuffle” button turns shuffle on, and a “Play” button turns it off', async () => {
    const { player, titles, now } = open({ random: () => 0.99 });
    await player.playTracks(songs('ABCDE'), { shuffle: true });
    expect(player.snapshot.shuffle).toBe(true);
    expect(now()).toBe('E');
    await player.playTracks(songs('ABCDE'), { shuffle: false });
    expect(player.snapshot.shuffle).toBe(false);
    expect(titles()).toBe('ABCDE');
    expect(now()).toBe('A');
  });

  test('starts with the chosen song when shuffle is already on', async () => {
    const { player, titles, now, upNext } = open({ random: () => 0 });
    player.setShuffle(true);
    await player.playTracks(songs('ABCDE'), { startIndex: 3 });
    expect(now()).toBe('D');
    expect(player.snapshot.position).toBe(0);
    expect(upNext()).not.toBe('ABCE');
    expect([...titles()].sort().join('')).toBe('ABCDE');
    player.setShuffle(false);
    expect(titles()).toBe('ABCDE');
  });

  test('passes the repeat mode on, also to a later connection', () => {
    const { instance, player } = open();
    player.setRepeat('one');
    expect(instance.repeatMode).toBe(1);
    player.setRepeat('all');
    const next = new FakeMusicKitInstance();
    player.attach(next, fakeMusicKit(next));
    expect(next.repeatMode).toBe(2);
    expect(player.snapshot.repeat).toBe('all');
    expect(instance.listenerCount).toBe(0);
  });
});

describe('volume', () => {
  test('mutes and returns to the same level', () => {
    const { instance, player } = open();
    player.setVolume(0.4);
    player.setMuted(true);
    expect(instance.volume).toBe(0);
    player.setMuted(false);
    expect(instance.volume).toBeCloseTo(0.4);
  });

  test('keeps the volume within range', () => {
    const { instance, player } = open();
    player.setVolume(7);
    expect(instance.volume).toBe(1);
    player.setVolume(-1);
    expect(instance.volume).toBe(0);
  });
});

describe('radio', () => {
  const station: Station = {
    kind: 'station',
    source: 'catalog',
    id: 'ra.1',
    title: 'Harbour Radio',
    subtitle: 'Live',
    live: true,
    playParams: { id: 'ra.1', kind: 'radioStation', format: 'stream' },
  };

  test('shows a live stream without a length', async () => {
    const { player } = open();
    await player.playStation(station);
    expect(player.snapshot).toMatchObject({ status: 'playing', mode: 'station', durationMs: 0 });
    expect(player.snapshot.current?.track).toMatchObject({ title: 'Harbour Radio', live: true });
  });

  test('shows the song a live station is playing', async () => {
    const { instance, player } = open();
    await player.playStation(station);
    instance.emit('timedMetadataDidChange', { title: 'Glass Harbour', performer: 'The Paper Lanterns', album: 'Tidewater' });
    await settle();
    expect(player.snapshot.current?.track).toMatchObject({
      title: 'Glass Harbour',
      artist: 'The Paper Lanterns',
      album: 'Harbour Radio',
      live: true,
    });
    instance.emit('timedMetadataDidChange', {});
    await settle();
    expect(player.snapshot.current?.track.title).toBe('Harbour Radio');
  });

  test('says why songs cannot be queued behind a station', async () => {
    const { player } = open();
    await player.playStation(station);
    await expect(player.playNext(songs('A'))).rejects.toMatchObject({ code: 'refused' });
    expect(player.snapshot.mode).toBe('station');
  });

  test('stops instead of pausing, because a live stream has no pause, and can start again', async () => {
    const { instance, player } = open();
    await player.playStation(station);
    await player.toggle();
    expect(instance.calls).toContain('stop');
    expect(player.snapshot.status).toBe('paused');
    expect(player.snapshot.current?.track.title).toBe('Harbour Radio');
    await player.toggle();
    expect(player.snapshot.status).toBe('playing');
  });
});
