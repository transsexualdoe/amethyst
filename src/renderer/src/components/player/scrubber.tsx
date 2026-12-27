import { usePlayer } from '@/app/stores';
import { Slider } from '@/components/ui/slider';
import { usePlaybackTime } from '@/hooks/use-playback-time';
import { formatClock } from '@/lib/format';

const KEY_STEP_SECONDS = 5;

/** The position in the song, with elapsed time on the left and remaining time on the right. */
export function Scrubber({ timeClassName = 'text-2xs' }: { timeClassName?: string }) {
  const seconds = usePlaybackTime();
  const durationMs = usePlayer((state) => state.durationMs);
  const isLive = usePlayer((state) => state.current?.track.live === true);
  const seek = usePlayer((state) => state.seek);

  if (isLive) {
    return (
      <p className="flex items-center justify-center gap-1.5 text-2xs font-semibold tracking-widest text-accent-ink">
        <span className="size-1.5 animate-pulse rounded-full bg-accent" />
        LIVE
      </p>
    );
  }

  const time = `w-9 shrink-0 text-faint tabular-nums ${timeClassName}`;
  return (
    <div className="flex items-center gap-1.5">
      <Slider
        label="Position in the song"
        value={seconds}
        max={durationMs / 1_000}
        step={KEY_STEP_SECONDS}
        isDisabled={durationMs === 0}
        valueText={(value) => `${formatClock(value * 1_000)} of ${formatClock(durationMs)}`}
        onCommit={(value) => void seek(value)}
        className="min-w-0 flex-1"
        before={(value) => <span className={`${time} text-right`}>{formatClock(value * 1_000)}</span>}
        after={(value) => <span className={time}>−{formatClock(durationMs - value * 1_000)}</span>}
      />
    </div>
  );
}
