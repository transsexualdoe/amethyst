import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, FastForward, ListMusic, Pause, Play, Repeat, Repeat1, Rewind, Shuffle, X } from 'lucide-react';
import type { PhoneTrack } from '@shared/phone';
import { formatClock } from '@/lib/format';
import { artworkUrl } from '@/musickit/mappers';
import { player, usePlayback } from '../store';
import { Cover, Songs } from './songs';

export function MiniPlayer() {
  const track = usePlayback(state => state.track);
  const [open, setOpen] = useState(false);
  if (!track) return null;
  return (
    <>
      {!open && <Notice />}
      <div className="mini">
        <button type="button" className="item" aria-label="Now playing" onClick={() => setOpen(true)}>
          <Cover cover={track.cover} />
          <span className="copy"><span>{track.title}</span><small>{track.artist}</small></span>
        </button>
        <PlayPause />
        <Next />
        <Timeline mini />
      </div>
      {open && <NowPlaying track={track} close={() => setOpen(false)} />}
    </>
  );
}

function Notice() {
  const message = usePlayback(state => state.message);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => player.state.setState({ message: '' }), 5000);
    return () => clearTimeout(timer);
  }, [message]);
  if (!message) return null;
  return <p className="notice" role="status">{message}</p>;
}

function PlayPause() {
  const playing = usePlayback(state => state.playing);
  const Icon = playing ? Pause : Play;
  return (
    <button type="button" className="play" aria-label={playing ? 'Pause' : 'Play'} onClick={() => player.toggle()}>
      <Icon fill="currentColor" />
    </button>
  );
}

function Next() {
  return (
    <button type="button" aria-label="Next" onClick={() => player.next()}>
      <FastForward fill="currentColor" />
    </button>
  );
}

function Timeline({ mini = false }: { mini?: boolean }) {
  const duration = usePlayback(state => state.duration);
  const position = usePlayback(state => state.position);
  if (mini) return <progress aria-label="Progress" value={position} max={duration || 1} />;
  return (
    <div className="timeline">
      <div className="seek">
        <progress aria-hidden value={position} max={duration || 1} />
        <input type="range" min={0} max={duration} value={position} step={0.1} disabled={!duration}
          aria-label="Seek" aria-valuetext={formatClock(position * 1000)}
          onChange={event => player.seek(event.target.valueAsNumber)} />
      </div>
      <div>
        <span>{formatClock(position * 1000)}</span>
        <span>{formatClock(duration * 1000)}</span>
      </div>
    </div>
  );
}

function Controls() {
  const shuffle = usePlayback(state => state.shuffle);
  const repeat = usePlayback(state => state.repeat);
  const Loop = repeat === 'one' ? Repeat1 : Repeat;
  return (
    <div className="controls">
      <button type="button" aria-label="Shuffle" aria-pressed={shuffle} onClick={() => { player.shuffle = !shuffle; }}>
        <Shuffle size={21} />
      </button>
      <button type="button" aria-label="Previous" onClick={() => player.previous()}>
        <Rewind fill="currentColor" />
      </button>
      <PlayPause />
      <Next />
      <button type="button" aria-label={'Repeat ' + repeat} aria-pressed={repeat !== 'off'}
        onClick={() => { player.repeat = repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off'; }}>
        <Loop size={21} />
      </button>
    </div>
  );
}

function NowPlaying({ track, close }: { track: PhoneTrack; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const queue = usePlayback(state => state.queue);
  const songs = useMemo(() => queue.map(entry => entry.track), [queue]);
  const art = track.cover && artworkUrl({ url: track.cover }, 160);
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog aria-label="Now playing" ref={dialog} onCancel={close}>
      <div className="backdrop">{art && <img alt="" src={art} />}</div>
      <div className="full">
        <header>
          <button type="button" className="icon" aria-label="Close player" onClick={close}><ChevronDown /></button>
          <strong>{queueOpen ? 'Queue' : 'Now playing'}</strong>
          <button type="button" className="icon" aria-label="Queue" aria-pressed={queueOpen} onClick={() => setQueueOpen(!queueOpen)}>
            {queueOpen ? <X /> : <ListMusic />}
          </button>
        </header>
        {queueOpen ? (
          <Songs tracks={songs} inQueue />
        ) : (
          <div className="art">
            <Cover cover={track.cover} size={390} />
          </div>
        )}
        <Notice />
        <section>
          <h2>{track.title}</h2>
          <p>{track.artist}</p>
          {track.album && !queueOpen && <small>{track.album}</small>}
          <Timeline />
          <Controls />
        </section>
      </div>
    </dialog>
  );
}
