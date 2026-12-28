import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhoneTrack } from '@shared/phone';
import { PhonePlayer } from '../../../../src/renderer/phone/player';

const songs: PhoneTrack[] = ['One', 'Two', 'Three'].map((title, index) => ({
  id: String(index),
  title,
  album: 'Home',
  artist: 'River',
  durationMs: 180_000,
  cover: '/cover/' + index + '?size={w}',
}));

function setup(session?: MediaSession, check?: () => Promise<boolean>) {
  const audio = new Audio();
  vi.spyOn(audio, 'play').mockResolvedValue();
  vi.spyOn(audio, 'pause').mockImplementation(() => {});
  vi.spyOn(audio, 'load').mockImplementation(() => {});
  const player = new PhonePlayer(audio, session, check);
  const fire = (type: string) => audio.dispatchEvent(new Event(type));
  const state = player.state.getState;
  return { audio, player, fire, state };
}

describe('Phone playback', () => {
  it('switches songs synchronously inside ended and stops after the last song', () => {
    const { audio, player, fire, state } = setup();
    player.play(songs, 1);
    expect(audio.getAttribute('src')).toBe('/song/1');
    fire('ended');
    expect(audio.getAttribute('src')).toBe('/song/2');
    expect(audio.play).toHaveBeenCalledTimes(2);
    fire('ended');
    expect(audio.play).toHaveBeenCalledTimes(2);
    expect(state().playing).toBe(false);
    player.toggle();
    expect(audio.getAttribute('src')).toBe('/song/0');
  });

  it('goes back unless the song has played for more than three seconds', () => {
    const { audio, player, state } = setup();
    player.play(songs, 0);
    player.next();
    expect(state().track).toBe(songs[1]);
    player.seek(10);
    player.previous();
    expect(state().track).toBe(songs[1]);
    expect(audio.currentTime).toBe(0);
    player.previous();
    expect(state().track).toBe(songs[0]);
    player.toggle();
    expect(audio.pause).toHaveBeenCalled();
  });

  it('repeats one song only on ended, and loops the queue on repeat all', () => {
    const { player, fire, state } = setup();
    player.play(songs, 1);
    player.repeat = 'one';
    fire('ended');
    expect(state().track).toBe(songs[1]);
    player.next();
    expect(state().track).toBe(songs[2]);
    player.repeat = 'all';
    fire('ended');
    expect(state().track).toBe(songs[0]);
  });

  it('shuffles without restarting, and restores the original order including duplicates', () => {
    const { audio, player, state } = setup();
    player.play([...songs, songs[1]!], 3);
    player.shuffle = true;
    expect(state().index).toBe(0);
    expect(state().track).toBe(songs[1]);
    expect(state().queue).toHaveLength(4);
    player.shuffle = false;
    expect(state().index).toBe(3);
    expect(state().queue.map(item => item.track)).toEqual([...songs, songs[1]]);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('can change what comes next without changing the saved playlist', () => {
    const { player, state } = setup();
    player.play(songs, 0);
    player.remove(1);
    player.append(songs[0]!);
    expect(state().queue.map(item => item.track.title)).toEqual(['One', 'Three', 'One']);
    expect(songs).toHaveLength(3);
    player.jump(1);
    expect(state().track).toBe(songs[2]);
  });

  it('skips an unsupported song, reports it and stops after one failed round', () => {
    const { audio, player, state, fire } = setup();
    player.repeat = 'all';
    player.play(songs, 1);
    fire('error');
    expect(state().track).toBe(songs[2]);
    expect(state().message).toContain('Two');
    fire('error');
    fire('error');
    expect(audio.play).toHaveBeenCalledTimes(3);
    expect(state().playing).toBe(false);
    expect(state().message).toMatch(/can't play/i);
  });

  it('does not skip twice for both error and the rejected play promise', async () => {
    const { audio, player, fire, state } = setup();
    vi.mocked(audio.play).mockRejectedValueOnce(new DOMException('Format', 'NotSupportedError'));
    player.play(songs, 0);
    fire('error');
    await Promise.resolve();
    expect(state().track).toBe(songs[1]);
  });

  it('does not skip songs when the browser requires a tap to play', async () => {
    const { audio, player, state } = setup();
    vi.mocked(audio.play).mockRejectedValueOnce(new DOMException('Tap', 'NotAllowedError'));
    player.play(songs, 0);
    await Promise.resolve();
    expect(state().playing).toBe(false);
    expect(state().track).toBe(songs[0]);
    expect(state().message).toContain('Play');
  });

  it('stops trying songs when the PC is unreachable and clears everything on removal', async () => {
    const { audio, player, state, fire } = setup(undefined, async () => false);
    player.play(songs, 0);
    fire('error');
    await Promise.resolve();
    expect(state().playing).toBe(false);
    expect(audio.play).toHaveBeenCalledTimes(1);
    player.clear();
    expect(state().track).toBeNull();
    expect(state().queue).toEqual([]);
    expect(audio.hasAttribute('src')).toBe(false);
    expect(audio.load).toHaveBeenCalled();
  });

  it('can play when a phone exposes Media Session but blocks its controls', () => {
    const unavailable = () => { throw new DOMException('Unavailable', 'NotSupportedError'); };
    const session = { setActionHandler: unavailable, setPositionState: unavailable } as unknown as MediaSession;
    const { audio, player } = setup(session);
    player.play(songs, 0);
    expect(audio.play).toHaveBeenCalledOnce();
  });

  it('passes metadata, position and controls to Media Session when available', () => {
    const handlers = new Map<string, MediaSessionActionHandler>();
    const session = {
      setActionHandler: (action: string, handler: MediaSessionActionHandler) => handlers.set(action, handler),
      setPositionState: vi.fn(),
    } as unknown as MediaSession;
    vi.stubGlobal('MediaMetadata', function metadata(data: MediaMetadataInit) { return data; });
    try {
      const { player, state } = setup(session);
      player.play(songs, 0);
      expect(session.metadata).toMatchObject({
        title: 'One',
        artist: 'River',
        album: 'Home',
        artwork: [{ src: '/cover/0?size=640' }],
      });
      handlers.get('seekto')!({ action: 'seekto', seekTime: 20 });
      expect(session.setPositionState).toHaveBeenCalledWith(expect.objectContaining({ duration: 180, position: 20 }));
      handlers.get('nexttrack')!({ action: 'nexttrack' });
      expect(state().track).toBe(songs[1]);
      handlers.get('pause')!({ action: 'pause' });
      expect(state().playing).toBe(false);
      player.clear();
      expect(session.metadata).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('What the phone tells the PC', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => void vi.useRealTimers());

  function listening() {
    const audio = new Audio();
    vi.spyOn(audio, 'play').mockResolvedValue();
    vi.spyOn(audio, 'pause').mockImplementation(() => {});
    vi.spyOn(audio, 'load').mockImplementation(() => {});
    const heard: string[] = [];
    const player = new PhonePlayer(audio, undefined, undefined, (track, event) => heard.push(`${track.title} ${event}`));
    const fire = (type: string) => audio.dispatchEvent(new Event(type));
    /** Lets the song play on for a while, with a reading only every few seconds. */
    const listen = (seconds: number, every = 1) => {
      for (let passed = 0; passed < seconds; passed += every) {
        vi.setSystemTime(Date.now() + every * 1000);
        audio.currentTime += every;
        fire('timeupdate');
      }
    };
    const start = (index = 0) => {
      player.play(songs, index);
      audio.currentTime = 0;
      fire('playing');
    };
    return { audio, player, fire, listen, start, heard };
  }

  it('counts a song once, after half of it', () => {
    const { listen, start, heard } = listening();
    start();
    listen(85);
    expect(heard).toEqual([]);
    listen(90);
    expect(heard).toEqual(['One played']);
  });

  it('counts a song on a locked phone that gives hardly any readings', () => {
    const { audio, fire, listen, start, heard } = listening();
    start();
    listen(150, 50);
    expect(heard).toEqual(['One played']);

    // Nothing at all between the start of a song and its end.
    start(1);
    vi.setSystemTime(Date.now() + 180_000);
    audio.currentTime = 180;
    fire('pause');
    fire('ended');
    expect(heard).toEqual(['One played', 'Two played']);
  });

  it('counts what was heard before a jump, but not the part that was jumped over', () => {
    const { audio, player, listen, start, heard } = listening();
    start();
    vi.setSystemTime(Date.now() + 40_000);
    audio.currentTime = 40;
    player.seek(100);
    listen(45);
    expect(heard).toEqual([]);
    listen(10);
    expect(heard).toEqual(['One played']);
  });

  it('notes a song that is left within the first seconds', () => {
    const { player, fire, listen, start, heard } = listening();
    start();
    listen(5);
    player.next();
    expect(heard).toEqual(['One skipped']);
    fire('playing');
    listen(40);
    player.next();
    expect(heard).toEqual(['One skipped']);
  });

  it('does not blame songs that never made a sound, or the end of the connection', () => {
    const { player, listen, start, heard } = listening();
    player.play(songs, 0);
    player.next();
    expect(heard).toEqual([]);
    start();
    listen(5);
    player.clear();
    start(1);
    expect(heard).toEqual([]);
  });

  it('does not call a song skipped that broke off by itself', async () => {
    const { fire, listen, start, heard } = listening();
    start();
    listen(5);
    fire('error');
    await new Promise((resolve) => setTimeout(resolve));
    fire('playing');
    listen(100);
    expect(heard).toEqual(['Two played']);
  });

  it('counts a repeated song every time', () => {
    const { audio, player, fire, listen, start, heard } = listening();
    player.repeat = 'one';
    start();
    listen(180);
    fire('ended');
    audio.currentTime = 0;
    fire('playing');
    listen(180);
    expect(heard).toEqual(['One played', 'One played']);
  });
});
