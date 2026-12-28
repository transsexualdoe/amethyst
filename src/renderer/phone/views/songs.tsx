import { useRef, type ReactNode } from 'react';
import { ListPlus, X } from 'lucide-react';
import { useVirtualizer } from '@tanstack/react-virtual';
import type { PhoneTrack } from '@shared/phone';
import { Artwork } from '@/components/ui/artwork';
import { formatClock } from '@/lib/format';
import { player, usePlayback } from '../store';

export function Cover({ cover, size = 48, round }: { cover?: string; size?: number; round?: boolean }) {
  return <Artwork artwork={cover ? { url: cover } : undefined} size={size} isRound={round} className="cover" />;
}

/** Mount only the visible rows even when the PC holds thousands of songs. */
export function Rows({ count, row }: { count: number; row: (index: number) => ReactNode }) {
  const list = useRef<HTMLDivElement>(null);
  const rows = useVirtualizer({
    count,
    getScrollElement: () => list.current,
    estimateSize: () => 68,
    overscan: 4,
  });
  return (
    <div ref={list} className="scroll">
      <div className="relative" style={{ height: rows.getTotalSize() }} role="list">
        {rows.getVirtualItems().map(({ index, start }) => (
          <div className="absolute inset-x-0" style={{ top: start }} role="listitem" key={index}>
            {row(index)}
          </div>
        ))}
      </div>
    </div>
  );
}

interface SongsProps {
  tracks: PhoneTrack[];
  inQueue?: boolean;
}

export function Songs({ tracks, inQueue = false }: SongsProps) {
  const current = usePlayback(state => state.track);
  const playing = usePlayback(state => state.playing);
  const currentIndex = usePlayback(state => state.index);
  return (
    <Rows count={tracks.length} row={index => {
      const track = tracks[index]!;
      const active = inQueue ? currentIndex === index : current?.id === track.id;
      return (
        <div className="song">
          <button
            type="button" className="item" aria-label={'Play ' + track.title} aria-current={active}
            onClick={() => inQueue ? player.jump(index) : player.play(tracks, index)}
          >
            <Cover cover={track.cover} />
            <span className="copy">
              <span>{track.title}</span>
              <small>{track.artist}</small>
            </span>
            {active ? (
              <span className="equalizer" data-playing={playing || undefined} aria-hidden><i /><i /><i /></span>
            ) : <span className="time">{formatClock(track.durationMs)}</span>}
          </button>
          {!inQueue && <button
            type="button" className="icon" aria-label={'Add ' + track.title + ' to queue'}
            onClick={() => {
              player.append(track);
              if (current) player.state.setState({ message: 'Added “' + track.title + '” to the queue.' });
            }}
          ><ListPlus size={19} /></button>}
          {inQueue && index > currentIndex && (
            <button type="button" className="icon" aria-label={'Remove ' + track.title} onClick={() => player.remove(index)}>
              <X size={18} />
            </button>
          )}
        </div>
      );
    }} />
  );
}
