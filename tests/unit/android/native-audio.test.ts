import type { Track } from '@shared/track';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { FileMusic, fileMusicKit } from '@/files/file-music';
import type { MusicError } from '@/musickit/errors';
import { PlayerController } from '@/musickit/player';
import { Host } from '../../../src/android/host';
import { NativeAudio, type PlaybackState } from '../../../src/android/native-audio';
import { FakePhone } from '../../support/fake-phone';
import { track } from '../../support/tracks';

const file = (title: string): Track =>
  track(title, { id: `file:${title}`, source: 'file', playParams: { file: `/files/song/${title}` } });

/** Android's player, as far as the page can tell. */
class FakePlayer {
  state: Omit<PlaybackState, 'seq'> = { phase: 'empty', isWanted: false, position: 0, duration: 0 };
  seq = 0;
  /** Paths that cannot be played. */
  readonly broken = new Set<string>();
  readonly loaded: string[] = [];
  readonly phone: FakePhone;

  constructor(phone: FakePhone) {
    this.phone = phone;
    const does = (method: string, work: (params: Record<string, unknown>) => void) => {
      phone.answers[method] = (params) => {
        this.seq = Number(params['seq']);
        work(params);
        this.tell();
      };
    };
    does('player.load', ({ path, position }) => {
      this.loaded.push(String(path));
      this.state = { phase: 'loading', isWanted: true, position: Number(position), duration: 0 };
      setTimeout(() => {
        if (this.broken.has(String(path))) this.set({ phase: 'failed', isWanted: false });
        else this.set({ phase: 'ready', duration: 200 });
      }, 5);
    });
    does('player.play', () => (this.state = { ...this.state, isWanted: true }));
    does('player.pause', () => (this.state = { ...this.state, isWanted: false }));
    does('player.seek', ({ position }) => (this.state = { ...this.state, position: Number(position) }));
    does('player.unload', () => (this.state = { phase: 'empty', isWanted: false, position: 0, duration: 0 }));
  }

  /** Something that happens without the page asking for it. */
  set(change: Partial<FakePlayer['state']>): void {
    this.state = { ...this.state, ...change };
    this.tell();
  }

  tell(): void {
    this.phone.emit('player.state', { ...this.state, seq: this.seq } satisfies PlaybackState);
  }
}

function open() {
  const phone = new FakePhone();
  const native = new FakePlayer(phone);
  const audio = new NativeAudio(new Host(phone.port), (address) => address.replace('/files/song/', '/music/'));
  const player = new PlayerController();
  player.attach(new FileMusic(audio, { exists: async () => true }), fileMusicKit);
  const errors: [MusicError['code'], string | undefined][] = [];
  player.onError((error, failed) => errors.push([error.code, failed?.title]));
  return { phone, native, audio, player, errors };
}

const wait = (milliseconds = 100) => vi.advanceTimersByTimeAsync(milliseconds);
const now = ({ snapshot }: PlayerController) => `${snapshot.status} ${snapshot.current?.track.title ?? '-'}`;

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('playing through Android', () => {
  test('goes from song to song, then stops', async () => {
    const { native, player } = open();
    void player.playTracks([file('One'), file('Two')]);
    await wait();
    expect(now(player)).toBe('playing One');
    expect(player.snapshot.durationMs).toBe(200_000);
    native.set({ phase: 'ended', isWanted: true, position: 200 });
    await wait();
    expect(now(player)).toBe('playing Two');
    expect(native.loaded).toEqual(['/music/One', '/music/Two']);
    native.set({ phase: 'ended', isWanted: true, position: 200 });
    await wait();
    expect(now(player)).toBe('idle -');
    expect(native.state.phase).toBe('empty');
  });

  test('counts the seconds itself between two messages, and not while it stands still', async () => {
    const { native, player } = open();
    void player.playTracks([file('One')]);
    await wait(5);
    const start = player.currentTime();
    await wait(10_000);
    expect(player.currentTime() - start).toBeCloseTo(10, 1);
    await player.pause();
    await wait(5_000);
    const paused = player.currentTime();
    await wait(5_000);
    expect(player.currentTime()).toBe(paused);
    native.set({ isWanted: true, position: 199 });
    await wait(5_000);
    expect(player.currentTime()).toBe(200);
  });

  test('follows the lock screen and other apps that want the speaker', async () => {
    const { native, player } = open();
    void player.playTracks([file('One')]);
    await wait();
    native.set({ isWanted: false, position: 12 });
    await wait();
    expect(now(player)).toBe('paused One');
    expect(player.currentTime()).toBe(12);
    native.set({ isWanted: true });
    await wait();
    expect(now(player)).toBe('playing One');
  });

  test('pauses, seeks and goes on', async () => {
    const { native, player } = open();
    void player.playTracks([file('One')]);
    await wait();
    await player.pause();
    await player.seek(90);
    await wait();
    expect(now(player)).toBe('paused One');
    expect(player.currentTime()).toBe(90);
    await player.toggle();
    await wait();
    expect(now(player)).toBe('playing One');
    expect(native.state).toMatchObject({ position: 90, isWanted: true });
  });

  test('ignores news that was sent before Android heard of the last wish', async () => {
    const { native, audio, player } = open();
    void player.playTracks([file('One')]);
    await wait();
    const { seq } = native;
    audio.pause();
    native.phone.emit('player.state', { phase: 'ready', isWanted: true, position: 5, duration: 200, seq });
    expect(audio.paused).toBe(true);
    await wait();
    expect(now(player)).toBe('paused One');
  });

  test('skips a song that cannot be played', async () => {
    const { native, player, errors } = open();
    native.broken.add('/music/Broken');
    void player.playTracks([file('One'), file('Broken'), file('Two')]);
    await wait();
    native.set({ phase: 'ended', position: 200 });
    await wait(500);
    expect(now(player)).toBe('playing Two');
    expect(errors).toEqual([['file-unsupported', 'Broken']]);
  });

  test('says so when a song breaks off in the middle', async () => {
    const { native, player, errors } = open();
    void player.playTracks([file('One')]);
    await wait();
    native.set({ phase: 'failed', isWanted: false });
    await wait(500);
    expect(errors).toEqual([['file-unsupported', 'One']]);
  });

  test('plays only the last of two songs chosen quickly', async () => {
    const { native, player } = open();
    void player.playTracks([file('One')]);
    void player.playTracks([file('Two')]);
    await wait(2_000);
    expect(now(player)).toBe('playing Two');
    expect(native.loaded.at(-1)).toBe('/music/Two');
  });

  test('repeats one song from its start', async () => {
    const { native, player } = open();
    player.setRepeat('one');
    void player.playTracks([file('One')]);
    await wait();
    native.set({ phase: 'ended', position: 200 });
    await wait();
    expect(now(player)).toBe('playing One');
    expect(native.loaded).toHaveLength(2);
    expect(player.currentTime()).toBeLessThan(1);
  });
});
