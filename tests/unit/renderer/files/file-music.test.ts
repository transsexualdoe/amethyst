import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Track } from '@shared/track';
import { FileMusic, fileMusicKit } from '@/files/file-music';
import type { MusicError } from '@/musickit/errors';
import { PlayerController } from '@/musickit/player';
import { FakeAudio } from '../../../support/fake-audio';
import { track } from '../../../support/tracks';

const file = (title: string): Track =>
  track(title, { id: `file:${title}`, source: 'file', playParams: { file: `amethyst-files://song/${title}` } });
const address = (title: string) => `amethyst-files://song/${title}`;

function open(exists = true) {
  const audio = new FakeAudio();
  const music = new FileMusic(audio as unknown as HTMLAudioElement, { exists: async () => exists });
  const player = new PlayerController();
  player.attach(music, fileMusicKit);
  const errors: [MusicError['code'], string | undefined][] = [];
  player.onError((error, failed) => errors.push([error.code, failed?.title]));
  return { audio, player, errors };
}

const wait = (milliseconds = 100) => vi.advanceTimersByTimeAsync(milliseconds);
const now = ({ snapshot }: PlayerController) => `${snapshot.status} ${snapshot.current?.track.title ?? '-'}`;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('playing files', () => {
  test('plays a list one after the other, then stops', async () => {
    const { audio, player } = open();
    void player.playTracks([file('One'), file('Two')]);
    await wait();
    expect(now(player)).toBe('playing One');
    expect(player.snapshot).toMatchObject({ mode: 'songs', durationMs: 200_000, isPreview: false });
    expect(audio.src).toBe(address('One'));
    audio.finish();
    await wait();
    expect(now(player)).toBe('playing Two');
    audio.finish();
    await wait();
    expect(now(player)).toBe('idle -');
  });

  test('pauses, goes on, seeks and stops', async () => {
    const { audio, player } = open();
    void player.playTracks([file('One')]);
    await wait();
    await player.pause();
    await wait();
    expect(now(player)).toBe('paused One');
    void player.toggle();
    await wait();
    expect(now(player)).toBe('playing One');
    void player.seek(42);
    await wait();
    expect(audio.currentTime).toBe(42);
    expect(player.currentTime()).toBe(42);
    void player.stop();
    await wait();
    expect(now(player)).toBe('idle -');
    expect(audio.src).toBe('');
  });

  test('repeats one song or the whole list', async () => {
    const { audio, player } = open();
    player.setRepeat('one');
    void player.playTracks([file('One'), file('Two')]);
    await wait();
    audio.finish();
    await wait();
    expect(now(player)).toBe('playing One');
    expect(audio.currentTime).toBe(0);
    player.setRepeat('all');
    void player.next();
    await wait();
    audio.finish();
    await wait();
    expect(now(player)).toBe('playing One');
  });

  test('goes by the queue as it is changed', async () => {
    const { audio, player } = open();
    void player.playTracks([file('One'), file('Two')]);
    await wait();
    void player.playNext([file('Between')]);
    await wait();
    player.remove([player.snapshot.entries.at(-1)!.key]);
    audio.finish();
    await wait();
    expect(now(player)).toBe('playing Between');
    void player.previous();
    await wait();
    expect(now(player)).toBe('playing One');
  });

  test('plays only the last choice when choosing quickly', async () => {
    const { audio, player } = open();
    audio.loadMs = 300;
    void player.playTracks([file('One')]);
    await wait(50);
    void player.playTracks([file('Two')]);
    await wait(2_000);
    expect(now(player)).toBe('playing Two');
    expect(audio.src).toBe(address('Two'));
  });

  test('can be paused while it is loading', async () => {
    const { audio, player } = open();
    audio.loadMs = 300;
    void player.playTracks([file('One')]);
    await wait(50);
    void player.pause();
    await wait(2_000);
    expect(now(player)).toBe('paused One');
    expect(audio.paused).toBe(true);
  });

  test('shows new details of the songs in the queue without disturbing them', async () => {
    const { audio, player } = open();
    void player.playTracks([file('One'), file('Two')], { shuffle: true, startIndex: 0 });
    await wait();
    audio.currentTime = 12;
    const { key } = player.snapshot.current!;
    player.updateTracks([{ ...file('One'), artist: 'Found' }, { ...file('Two'), artist: 'Found too' }, file('Three')]);
    expect(player.snapshot.current).toMatchObject({ key, track: { artist: 'Found' } });
    expect(player.snapshot.entries.map((entry) => entry.track.artist)).toEqual(['Found', 'Found too']);
    await wait();
    expect(player.snapshot.current).toMatchObject({ key, track: { artist: 'Found' } });
    expect(audio.currentTime).toBe(12);
    const { snapshot } = player;
    player.updateTracks([{ ...file('One'), artist: 'Found' }]);
    expect(player.snapshot).toBe(snapshot);
    player.setShuffle(false);
    audio.finish();
    await wait();
    expect(player.snapshot.current).toMatchObject({ track: { title: 'Two', artist: 'Found too' } });
  });

  test('uses the volume', () => {
    const { audio, player } = open();
    player.setVolume(0.4);
    expect(audio.volume).toBe(0.4);
    player.setMuted(true);
    expect(audio.volume).toBe(0);
  });
});

describe('files that cannot be played', () => {
  test.each([
    [false, 'file-missing'],
    [true, 'file-unsupported'],
  ])('says why (still there: %s)', async (exists, code) => {
    const { audio, player } = open(exists);
    audio.broken.add(address('One'));
    const playing = expect(player.playTracks([file('One')])).rejects.toMatchObject({ code });
    await wait();
    await playing;
    expect(now(player)).toBe('idle -');
  });

  test('are skipped in the middle of a list, with a message', async () => {
    const { audio, player, errors } = open(false);
    audio.broken.add(address('Two'));
    void player.playTracks([file('One'), file('Two'), file('Three')]);
    await wait();
    audio.finish();
    await wait();
    expect(now(player)).toBe('playing Three');
    expect(errors).toEqual([['file-missing', 'Two']]);
  });

  test('say so when the drive disappears while playing', async () => {
    const { audio, player, errors } = open(false);
    void player.playTracks([file('One')]);
    await wait();
    audio.break();
    await wait();
    expect(errors).toEqual([['file-missing', 'One']]);
    expect(now(player)).toBe('idle -');
  });
});
