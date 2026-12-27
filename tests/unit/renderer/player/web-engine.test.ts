import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { WebPlayerCommand, WebPlayerState } from '@shared/web-player';
import { WebEngine } from '@/player/web-engine';
import { track } from '../../../support/tracks';

let sent: WebPlayerCommand[];
let engine: WebEngine;

beforeEach(() => {
  vi.useFakeTimers({ now: 100_000 });
  sent = [];
  engine = new WebEngine({ send: (command) => sent.push(command) });
});
afterEach(() => vi.useRealTimers());

const page = (overrides: Partial<WebPlayerState> = {}): WebPlayerState => ({
  status: 'playing',
  track: track('One', { id: '1' }),
  isPreview: false,
  seconds: 10,
  durationMs: 200_000,
  volume: 1,
  shuffle: false,
  repeat: 'off',
  capturedAt: Date.now(),
  ...overrides,
});

describe('following the page', () => {
  test('shows what it plays, and counts on between two readings', () => {
    engine.update(page());
    expect(engine.snapshot).toMatchObject({ status: 'playing', mode: 'web', durationMs: 200_000, current: { track: { title: 'One' } } });
    vi.advanceTimersByTime(150);
    expect(engine.currentTime()).toBeCloseTo(10.15, 3);
    engine.update(page({ status: 'paused', seconds: 10.2 }));
    vi.advanceTimersByTime(500);
    expect(engine.currentTime()).toBe(10.2);
  });

  test('never counts past the end of the song', () => {
    engine.update(page({ seconds: 199.9 }));
    vi.advanceTimersByTime(3_000);
    expect(engine.currentTime()).toBe(200);
  });

  test('takes details that the page learns later, without calling it a new song', () => {
    engine.update(page());
    const { key } = engine.snapshot.current!;
    const artwork = { url: 'https://is1-ssl.mzstatic.com/image/One/{w}x{h}bb.jpg' };
    engine.update(page({ track: track('One', { id: '1', artwork }) }));
    expect(engine.snapshot.current).toMatchObject({ key, track: { artwork } });
  });

  test('keeps one key per song, and does not report changes that are none', () => {
    engine.update(page());
    const { key } = engine.snapshot.current!;
    const listener = vi.fn();
    engine.subscribe(listener);
    engine.update(page({ seconds: 11 }));
    expect(listener).not.toHaveBeenCalled();
    engine.update(page({ track: track('Two', { id: '2' }) }));
    expect(engine.snapshot.current!.key).not.toBe(key);
    engine.update(page());
    expect(engine.snapshot.current!.key).not.toBe(key);
  });

  test('bridges the moment between two songs, but not a real end', () => {
    engine.update(page());
    engine.update(page({ track: null, status: 'paused' }));
    expect(engine.snapshot).toMatchObject({ status: 'loading', current: { track: { title: 'One' } } });
    vi.advanceTimersByTime(1_600);
    engine.update(page({ track: null, status: 'paused' }));
    expect(engine.snapshot).toMatchObject({ status: 'idle', current: null });
  });

  test('is silent the moment the page is gone', () => {
    engine.update(page());
    engine.update(null);
    expect(engine.snapshot).toMatchObject({ status: 'idle', current: null });
    expect(engine.currentTime()).toBe(0);
  });
});

describe('commands', () => {
  test('sends them to the page', async () => {
    engine.update(page());
    sent = [];
    await engine.next();
    await engine.previous();
    await engine.toggle();
    engine.update(page({ status: 'paused', capturedAt: Date.now() }));
    await engine.toggle();
    engine.setShuffle(true);
    engine.setRepeat('all');
    // “Previous” first goes back to the start, as everywhere else in the app.
    expect(sent).toEqual([
      { type: 'next' },
      { type: 'seek', seconds: 0 },
      { type: 'pause' },
      { type: 'play' },
      { type: 'shuffle', isOn: true },
      { type: 'repeat', mode: 'all' },
    ]);
  });

  test('counts as paused at once, even if an older reading still says otherwise', async () => {
    engine.update(page());
    await engine.pause();
    expect(engine.snapshot.status).toBe('paused');
    vi.advanceTimersByTime(100);
    engine.update(page({ seconds: 10.1 }));
    expect(engine.snapshot.status).toBe('paused');
    // But if the page really goes on, the app must not pretend.
    vi.advanceTimersByTime(1_500);
    engine.update(page({ seconds: 11.6 }));
    expect(engine.snapshot.status).toBe('playing');
  });

  test('moves to a new place at once, and stays there', async () => {
    engine.update(page());
    const seeks: number[] = [];
    engine.onSeek((seconds) => seeks.push(seconds));
    await engine.seek(90);
    expect(engine.currentTime()).toBeCloseTo(90);
    vi.advanceTimersByTime(100);
    engine.update(page({ seconds: 10.1 }));
    expect(engine.currentTime()).toBeCloseTo(90.1);
    engine.update(page({ seconds: 90.15 }));
    expect(engine.currentTime()).toBeCloseTo(90.15);
    expect(seeks).toEqual([90]);
    expect(sent.at(-1)).toEqual({ type: 'seek', seconds: 90 });
    await engine.seek(900);
    expect(sent.at(-1)).toEqual({ type: 'seek', seconds: 200 });
  });

  test('does not seek in live radio or without a song', async () => {
    await engine.seek(5);
    await engine.toggle();
    engine.update(page({ durationMs: 0, track: track('Live', { live: true }) }));
    sent = [];
    await engine.seek(5);
    expect(sent).toEqual([]);
    expect(engine.currentTime()).toBe(0);
  });
});

describe('volume', () => {
  test('gives a page that has just opened the volume of the app', () => {
    engine.setVolume(0.4);
    expect(sent).toEqual([]);
    engine.update(page({ volume: 1 }));
    expect(sent).toEqual([{ type: 'volume', level: 0.4 }]);
    engine.update(null);
    engine.update(page({ volume: 1 }));
    expect(sent).toHaveLength(2);
  });

  test('follows the volume control on the page', () => {
    engine.setVolume(0.4);
    engine.update(page({ volume: 1 }));
    vi.advanceTimersByTime(1_000);
    engine.update(page({ volume: 0.4 }));
    engine.update(page({ volume: 0.7 }));
    expect(engine.snapshot).toMatchObject({ volume: 0.7, muted: false });
    engine.update(page({ volume: 0 }));
    expect(engine.snapshot).toMatchObject({ volume: 0.7, muted: true });
    engine.update(page({ volume: 0.7 }));
    expect(engine.snapshot).toMatchObject({ volume: 0.7, muted: false });
    expect(sent).toHaveLength(1);
  });

  test('does not jump back while the volume is being dragged', () => {
    engine.update(page());
    engine.setVolume(0.8);
    engine.update(page({ volume: 0.8 }));
    engine.setVolume(0.5);
    engine.setVolume(0.2);
    engine.update(page({ volume: 0.5 }));
    expect(engine.snapshot.volume).toBe(0.2);
  });

  test('mutes and comes back to the same level', () => {
    engine.setVolume(0.6);
    engine.update(page());
    engine.setMuted(true);
    expect(engine.snapshot).toMatchObject({ volume: 0.6, muted: true });
    expect(sent.at(-1)).toEqual({ type: 'volume', level: 0 });
    engine.setMuted(false);
    expect(sent.at(-1)).toEqual({ type: 'volume', level: 0.6 });
  });

  test('says nothing to the page when nothing changes', () => {
    engine.setVolume(0.6);
    engine.update(page({ volume: 0.6 }));
    sent = [];
    engine.setVolume(0.6);
    expect(sent).toEqual([]);
  });
});
