// @vitest-environment happy-dom
import type { Track } from '@shared/track';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { PlaybackEngine, MusicPlayer } from '@/player/music-player';
import { createUiStore } from '@/stores/ui';
import { goBack } from '../../../src/android/back';
import { Host } from '../../../src/android/host';
import { showOnLockScreen } from '../../../src/android/lock-screen';
import { FakePhone } from '../../support/fake-phone';
import { track } from '../../support/tracks';

describe('the back button', () => {
  let ui: ReturnType<typeof createUiStore>;
  beforeEach(() => {
    ui = createUiStore({ view: 'songs' });
  });
  afterEach(() => document.body.replaceChildren());

  test('closes what is open, from the top down, and leaves the app at the end', () => {
    const { navigate, setNowPlayingOpen, toggleDrawer, openMenu } = ui.getState();
    navigate({ view: 'albums' });
    setNowPlayingOpen(true);
    toggleDrawer('lyrics');
    openMenu({ x: 0, y: 0, items: [] });

    expect(goBack(ui)).toBe(true);
    expect(ui.getState()).toMatchObject({ menu: null, drawer: 'lyrics', isNowPlayingOpen: true });
    expect(goBack(ui)).toBe(true);
    expect(ui.getState()).toMatchObject({ drawer: null, isNowPlayingOpen: true });
    expect(goBack(ui)).toBe(true);
    expect(ui.getState()).toMatchObject({ isNowPlayingOpen: false, route: { view: 'albums' } });
    expect(goBack(ui)).toBe(true);
    expect(ui.getState().route).toEqual({ view: 'songs' });
    expect(goBack(ui)).toBe(false);
  });

  test('closes only the last window that was opened', () => {
    const closed: string[] = [];
    for (const name of ['settings', 'folders']) {
      const dialog = document.createElement('dialog');
      dialog.setAttribute('open', '');
      dialog.addEventListener('cancel', () => {
        closed.push(name);
        dialog.remove();
      });
      document.body.append(dialog);
    }
    expect([goBack(ui), goBack(ui), goBack(ui)]).toEqual([true, true, false]);
    expect(closed).toEqual(['folders', 'settings']);
  });
});

describe('the lock screen', () => {
  function open() {
    const phone = new FakePhone();
    let tell: (snapshot: { current: { key: string; track: Track } | null }) => void = () => undefined;
    const files = { subscribe: (listener: typeof tell) => ((tell = listener), () => undefined) };
    const player = { next: vi.fn(async () => undefined), previous: vi.fn(async () => undefined) };
    showOnLockScreen(new Host(phone.port), {
      files: files as unknown as PlaybackEngine,
      player: player as unknown as MusicPlayer,
    });
    return { phone, player, tell: (current: { key: string; track: Track } | null) => tell({ current }) };
  }

  test('shows each song once, and again when more about it is found', () => {
    const { phone, tell } = open();
    const song = track('One', { album: 'Tidewater', artwork: { url: '/files/cover/abc?v=1&size={w}' } });
    tell({ key: 'a', track: song });
    tell({ key: 'a', track: song });
    tell(null);
    expect(phone.called('player.describe')).toEqual([
      { title: 'One', artist: song.artist, album: 'Tidewater', cover: '/files/cover/abc?v=1&size=640' },
    ]);
    tell({ key: 'a', track: { ...song, artist: 'The Beacons', artwork: undefined } });
    expect(phone.called('player.describe').at(-1)).toMatchObject({ artist: 'The Beacons', cover: '' });
  });

  test('has buttons for the next and the previous song', () => {
    const { phone, player } = open();
    phone.emit('player.skip', 'next');
    phone.emit('player.skip', 'previous');
    phone.emit('player.skip', 'next');
    expect(player.next).toHaveBeenCalledTimes(2);
    expect(player.previous).toHaveBeenCalledTimes(1);
  });
});
