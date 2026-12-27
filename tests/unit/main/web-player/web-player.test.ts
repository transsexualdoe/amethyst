import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { WebPlayerState } from '@shared/web-player';
import { WebPlayer, type WebPage } from '../../../../src/main/web-player/web-player';

const reading = (seconds: number) => ({
  state: 2,
  seconds,
  duration: 200,
  volume: 1,
  shuffle: 0,
  repeat: 0,
  item: { id: '1', type: 'song', playbackType: 3, name: 'Gridlines' },
});

class FakePage implements WebPage {
  url = 'https://music.apple.com/us/new';
  scripts: string[] = [];
  answer: () => Promise<unknown> = async () => reading(1);

  getURL(): string {
    return this.url;
  }

  executeJavaScript(script: string): Promise<unknown> {
    this.scripts.push(script);
    return this.answer();
  }
}

let states: (WebPlayerState | null)[];
let player: WebPlayer;
beforeEach(() => {
  vi.useFakeTimers();
  states = [];
  player = new WebPlayer({ onState: (state) => states.push(state) });
});
afterEach(() => {
  player.forget();
  vi.useRealTimers();
});

describe('following Apple’s page', () => {
  test('reads it several times a second', async () => {
    const page = new FakePage();
    let seconds = 0;
    page.answer = async () => reading((seconds += 0.2));
    player.follow(page);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(states.length).toBeGreaterThanOrEqual(4);
    expect(states.at(-1)).toMatchObject({ status: 'playing', track: { title: 'Gridlines' } });
  });

  test('says at once that nothing plays when the page is gone', async () => {
    const page = new FakePage();
    player.follow(page);
    await vi.advanceTimersByTimeAsync(300);
    player.forget();
    expect(states.at(-1)).toBeNull();
    const { length } = page.scripts;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(page.scripts).toHaveLength(length);
  });

  test('counts a page that does not answer as silent, and goes on when it does', async () => {
    const page = new FakePage();
    player.follow(page);
    await vi.advanceTimersByTimeAsync(300);
    page.answer = () => new Promise(() => undefined);
    await vi.advanceTimersByTimeAsync(1_300);
    expect(states.at(-1)).toBeNull();
    page.answer = async () => reading(9);
    await vi.advanceTimersByTimeAsync(1_300);
    expect(states.at(-1)).toMatchObject({ seconds: 9 });
  });

  test('ignores an answer that arrives after the page is gone', async () => {
    const page = new FakePage();
    let finish: (value: unknown) => void = () => undefined;
    page.answer = () => new Promise((resolve) => (finish = resolve));
    player.follow(page);
    await vi.advanceTimersByTimeAsync(300);
    player.forget();
    const { length } = states;
    finish(reading(3));
    await vi.advanceTimersByTimeAsync(100);
    expect(states).toHaveLength(length);
  });

  test('says only once that there is nothing', async () => {
    const page = new FakePage();
    page.answer = async () => null;
    player.follow(page);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(states).toEqual([null]);
  });

  test('runs nothing on Apple’s other pages, such as the one for signing in', async () => {
    const page = new FakePage();
    player.follow(page);
    await vi.advanceTimersByTimeAsync(300);
    page.url = 'https://idmsa.apple.com/signin';
    page.scripts = [];
    await vi.advanceTimersByTimeAsync(1_000);
    player.control({ type: 'play' });
    expect(page.scripts).toEqual([]);
    expect(states.at(-1)).toBeNull();
  });
});

test('passes commands on, and survives a page that refuses them', async () => {
  const page = new FakePage();
  player.control({ type: 'play' });
  player.follow(page);
  await vi.advanceTimersByTimeAsync(10);
  page.answer = () => Promise.reject(new Error('gone'));
  page.scripts = [];
  player.control({ type: 'seek', seconds: 5 });
  await vi.advanceTimersByTimeAsync(10);
  expect(page.scripts[0]).toContain('seekToTime(5)');
});
