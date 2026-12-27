import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createUiStore } from '@/stores/ui';

const open = () => createUiStore();
const view = (store: ReturnType<typeof open>) => store.getState().route.view;

describe('navigation', () => {
  test('goes back and forward', () => {
    const store = open();
    store.getState().navigate({ view: 'albums' });
    store.getState().navigate({ view: 'album', id: '1', source: 'catalog' });
    store.getState().back();
    expect(view(store)).toBe('albums');
    expect(store.getState()).toMatchObject({ canGoBack: true, canGoForward: true });
    store.getState().forward();
    expect(store.getState().route).toEqual({ view: 'album', id: '1', source: 'catalog' });
    expect(store.getState().canGoForward).toBe(false);
  });

  test('a new page replaces the pages ahead', () => {
    const store = open();
    store.getState().navigate({ view: 'albums' });
    store.getState().back();
    store.getState().navigate({ view: 'songs' });
    expect(store.getState().canGoForward).toBe(false);
    store.getState().back();
    expect(view(store)).toBe('listen-now');
    store.getState().back();
    expect(view(store)).toBe('listen-now');
  });

  test('opening the page that is already open adds nothing', () => {
    const store = open();
    store.getState().navigate({ view: 'album', id: '1', source: 'catalog' });
    store.getState().navigate({ view: 'album', id: '1', source: 'catalog' });
    store.getState().back();
    expect(view(store)).toBe('listen-now');
  });

  test('leaves the full-screen player when a page is opened from it', () => {
    const store = open();
    store.getState().setNowPlayingOpen(true);
    store.getState().navigate({ view: 'songs' });
    expect(store.getState().isNowPlayingOpen).toBe(false);
  });
});

describe('toasts', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test('disappear by themselves', () => {
    const store = open();
    store.getState().toast({ text: 'Added to Up Next' });
    expect(store.getState().toasts).toHaveLength(1);
    vi.advanceTimersByTime(10_000);
    expect(store.getState().toasts).toHaveLength(0);
  });

  test('do not pile up when the same thing happens again', () => {
    const store = open();
    for (let index = 0; index < 5; index += 1) store.getState().toast({ text: 'Apple Music cannot be reached.' });
    expect(store.getState().toasts).toHaveLength(1);
  });
});
