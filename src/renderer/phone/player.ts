import { createStore } from 'zustand/vanilla';
import { type ListenEvent, ListenTracker } from '@shared/listen-tracker';
import type { PhoneTrack } from '@shared/phone';
import { publishPlayback } from './session';

type Entry = { track: PhoneTrack; order: number };
type Repeat = 'off' | 'all' | 'one';

interface Playback {
  queue: Entry[];
  index: number;
  track: PhoneTrack | null;
  playing: boolean;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: Repeat;
  message: string;
}

const empty = {
  queue: [], index: -1, track: null, playing: false, position: 0, duration: 0, message: '',
};

/** Keep the same element across songs so the phone can play while locked. */
export class PhonePlayer {
  readonly state = createStore<Playback>(() => ({ ...empty, shuffle: false, repeat: 'off' }));
  private readonly audio: HTMLAudioElement;
  private readonly check?: () => Promise<boolean>;
  private revision = 0;
  private failed = 0;
  private finished = false;
  private order = 0;
  private readonly onHeard?: (track: PhoneTrack, event: ListenEvent) => void;
  private listening = new ListenTracker();
  private lastHeard: PhoneTrack | null = null;
  /** `playing` in the state is only what the listener wants. This is whether there is sound. */
  private sounding = false;

  constructor(
    audio: HTMLAudioElement,
    session?: MediaSession,
    check?: () => Promise<boolean>,
    onHeard?: (track: PhoneTrack, event: ListenEvent) => void,
  ) {
    this.audio = audio;
    this.check = check;
    this.onHeard = onHeard;
    if (session) publishPlayback(this, session);
    const updateTime = () => {
      const { duration, currentTime } = audio;
      if (Number.isFinite(duration)) this.state.setState({ position: currentTime, duration });
    };
    audio.addEventListener('timeupdate', () => {
      updateTime();
      this.listen();
    });
    audio.addEventListener('durationchange', updateTime);
    audio.addEventListener('playing', () => {
      this.state.setState({ playing: true });
      this.sounding = true;
      this.listen();
    });
    audio.addEventListener('pause', () => {
      this.silence();
      if (audio.paused) this.state.setState({ playing: false });
    });
    audio.addEventListener('error', () => void this.onFailure());
    // No awaiting a timer, a render or a network check between these songs.
    audio.addEventListener('ended', () => this.advance(true));
  }

  get repeat() { return this.state.getState().repeat; }
  set repeat(repeat: Repeat) { this.state.setState({ repeat }); }
  get shuffle() { return this.state.getState().shuffle; }
  set shuffle(shuffle: boolean) {
    if (this.shuffle === shuffle) return;
    const { queue, index } = this.state.getState();
    this.state.setState({ shuffle, ...reorder(queue, index, shuffle) });
  }

  play(tracks: PhoneTrack[], index: number) {
    if (!tracks[index]) return;
    const queue = tracks.map(track => ({ track, order: this.order++ }));
    const ordered = reorder(queue, index, this.shuffle);
    this.start(ordered.index, ordered.queue);
  }

  append(track: PhoneTrack) {
    const { queue } = this.state.getState();
    if (!queue.length) return this.play([track], 0);
    this.finished = false;
    this.state.setState({ queue: [...queue, { track, order: this.order++ }] });
  }

  remove(index: number) {
    const state = this.state.getState();
    if (index > state.index) this.state.setState({ queue: state.queue.filter((_, i) => i !== index) });
  }

  jump(index: number) {
    this.start(index);
  }

  toggle() {
    const { playing, track, index } = this.state.getState();
    if (!track) return;
    if (playing) return this.pause();
    if (this.finished) return this.start(0);
    if (this.failed || this.audio.error) return this.start(index);
    this.state.setState({ message: '' });
    this.resume();
  }

  seek(seconds: number) {
    const { duration } = this.state.getState();
    if (!duration || !Number.isFinite(seconds)) return;
    this.finished = false;
    this.listen();
    this.audio.currentTime = Math.min(duration, Math.max(0, seconds));
    this.state.setState({ position: this.audio.currentTime });
    this.listen();
  }

  previous() {
    const { index, queue } = this.state.getState();
    if (this.audio.currentTime > 3 || (!index && this.repeat !== 'all')) this.seek(0);
    else this.start(index > 0 ? index - 1 : queue.length - 1);
  }

  next() {
    this.advance(false);
  }

  clear() {
    this.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.state.setState(empty);
    // Losing the PC says nothing about the song.
    this.listening = new ListenTracker();
  }

  private advance(ended: boolean) {
    const { queue, index, repeat } = this.state.getState();
    if (ended && repeat === 'one') this.start(index);
    else if (index + 1 < queue.length) this.start(index + 1);
    else if (repeat === 'all') this.start(0);
    else {
      this.finished = true;
      this.pause();
    }
  }

  private start(index: number, queue = this.state.getState().queue, message = '') {
    const track = queue[index]?.track;
    if (!track) return;
    this.finished = false;
    if (!message) this.failed = 0;
    this.silence();
    this.audio.src = '/song/' + encodeURIComponent(track.id);
    this.state.setState({ queue, index, track, position: 0, duration: track.durationMs / 1000, message });
    this.listen(0);
    this.resume();
  }

  /**
   * Reads how far the song is, to notice when it counts as played or skipped.
   * A locked phone may give hardly any readings, so every change takes one too.
   */
  private listen(seconds = this.audio.currentTime) {
    const { queue, index, track, duration } = this.state.getState();
    const entry = queue[index];
    if (!track || !entry) return;
    const before = this.lastHeard;
    this.lastHeard = track;
    const event = this.listening.sample({
      key: String(entry.order), seconds, durationMs: duration * 1000, isPlaying: this.sounding, now: Date.now(),
    });
    const about = event === 'skipped' ? before : track;
    if (event && about) this.onHeard?.(about, event);
  }

  /** The sound stops here, and what was heard until now still counts. */
  private silence() {
    if (!this.sounding) return;
    this.listen();
    this.sounding = false;
    this.listen();
  }

  private pause() {
    this.revision++;
    this.audio.pause();
    this.state.setState({ playing: false });
  }

  private resume() {
    const revision = ++this.revision;
    this.state.setState({ playing: true });
    void this.audio.play().catch((error: Error) => {
      if (this.revision !== revision || error.name === 'AbortError') return;
      if (error.name === 'NotAllowedError') {
        this.state.setState({ playing: false, message: 'Tap Play to continue.' });
      } else {
        void this.onFailure();
      }
    });
  }

  private async onFailure() {
    // An error event and a rejected play promise may refer to the same song.
    const revision = ++this.revision;
    const { track } = this.state.getState();
    if (!track) return;
    const reachable = !this.check || await this.check();
    if (revision !== this.revision) return;
    this.failed++;
    const { queue, index, repeat } = this.state.getState();
    const message = "This phone can't play “" + track.title + "”.";
    if (!reachable || this.failed >= queue.length || (index + 1 === queue.length && repeat === 'off')) {
      this.pause();
      this.state.setState({ message: reachable ? message : 'Check your Wi-Fi and make sure Amethyst is open on your PC.' });
    } else {
      // The listener did not choose to leave this song.
      this.silence();
      this.listening = new ListenTracker();
      this.start((index + 1) % queue.length, queue, message);
    }
  }
}

/** Track the exact occurrence of a song, even if a playlist has duplicates. */
function reorder(entries: Entry[], index: number, shuffle: boolean) {
  const current = entries[index];
  if (!current) return { queue: entries, index };
  if (!shuffle) {
    const queue = [...entries].sort((a, b) => a.order - b.order);
    return { queue, index: queue.indexOf(current) };
  }
  const queue = entries.filter(entry => entry !== current);
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j]!, queue[i]!];
  }
  queue.unshift(current);
  return { queue, index: 0 };
}
