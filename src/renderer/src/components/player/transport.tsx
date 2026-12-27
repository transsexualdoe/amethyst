import { FastForward, Pause, Play, Repeat, Repeat1, Rewind, Shuffle, Volume1, Volume2, VolumeX } from 'lucide-react';
import { usePlayer } from '@/app/stores';
import { IconButton } from '@/components/ui/buttons';
import { Slider } from '@/components/ui/slider';

/** Shuffle, previous, play or pause, next and repeat. */
export function Transport({ size = 'small' }: { size?: 'small' | 'large' }) {
  const status = usePlayer((state) => state.status);
  const hasQueue = usePlayer((state) => state.current !== null || state.entries.length > 0);
  const isLive = usePlayer((state) => state.current?.track.live === true);
  const shuffle = usePlayer((state) => state.shuffle);
  const repeat = usePlayer((state) => state.repeat);
  const { toggle, next, previous, setShuffle, cycleRepeat } = usePlayerActions();

  const isLarge = size === 'large';
  const isRunning = status === 'playing' || status === 'loading';
  const PlayIcon = isRunning ? Pause : Play;

  return (
    <div className={`flex items-center ${isLarge ? 'gap-5' : 'gap-1.5'}`}>
      <IconButton
        icon={Shuffle}
        label="Shuffle"
        size={isLarge ? 20 : 15}
        isOn={shuffle}
        onClick={() => setShuffle(!shuffle)}
      />
      <IconButton
        icon={Rewind}
        label="Previous"
        size={isLarge ? 30 : 19}
        isFilled
        disabled={!hasQueue || isLive}
        onClick={() => void previous()}
        className="text-ink"
      />
      <button
        type="button"
        title={isRunning ? 'Pause' : 'Play'}
        aria-label={isRunning ? 'Pause' : 'Play'}
        disabled={!hasQueue}
        onClick={() => void toggle()}
        className={`no-drag relative flex shrink-0 items-center justify-center rounded-full bg-linear-to-b from-accent to-accent-deep text-white shadow-[0_4px_18px_-4px_rgb(168_85_247/0.7)] transition hover:brightness-110 active:scale-92 disabled:pointer-events-none disabled:opacity-35 disabled:shadow-none ${
          isLarge ? 'size-16' : 'size-9'
        }`}
      >
        <PlayIcon
          size={isLarge ? 28 : 17}
          fill="currentColor"
          strokeWidth={1.5}
          aria-hidden
          className={isRunning ? '' : 'translate-x-[1px]'}
        />
        {status === 'loading' && (
          // Appears only after a moment, because most songs start faster than that.
          <span className="absolute inset-0 animate-[fade_200ms_400ms_backwards,spin_900ms_linear_infinite] rounded-full border-2 border-white/25 border-t-white" />
        )}
      </button>
      <IconButton
        icon={FastForward}
        label="Next"
        size={isLarge ? 30 : 19}
        isFilled
        disabled={!hasQueue || isLive}
        onClick={() => void next()}
        className="text-ink"
      />
      <IconButton
        icon={repeat === 'one' ? Repeat1 : Repeat}
        label={{ off: 'Repeat: off', all: 'Repeat: all', one: 'Repeat: one song' }[repeat]}
        size={isLarge ? 20 : 15}
        isOn={repeat !== 'off'}
        onClick={cycleRepeat}
      />
    </div>
  );
}

export function VolumeControl({ className = 'w-24' }: { className?: string }) {
  const volume = usePlayer((state) => state.volume);
  const muted = usePlayer((state) => state.muted);
  const setVolume = usePlayer((state) => state.setVolume);
  const setMuted = usePlayer((state) => state.setMuted);
  const level = muted ? 0 : volume;

  return (
    <div className="flex items-center gap-1">
      <IconButton
        icon={level === 0 ? VolumeX : level < 0.5 ? Volume1 : Volume2}
        label={muted ? 'Unmute' : 'Mute'}
        onClick={() => setMuted(!muted)}
      />
      <Slider
        label="Volume"
        value={level}
        max={1}
        step={0.05}
        valueText={(value) => `${Math.round(value * 100)} percent`}
        onChange={setVolume}
        className={className}
      />
    </div>
  );
}

function usePlayerActions() {
  return {
    toggle: usePlayer((state) => state.toggle),
    next: usePlayer((state) => state.next),
    previous: usePlayer((state) => state.previous),
    setShuffle: usePlayer((state) => state.setShuffle),
    cycleRepeat: usePlayer((state) => state.cycleRepeat),
  };
}
