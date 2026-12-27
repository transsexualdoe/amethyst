import { useEffect, useState } from 'react';
import { useApp, usePlayer } from '@/app/stores';

/** Seconds into the current song, read again several times a second. */
export function usePlaybackTime(everyMs = 250): number {
  const { player } = useApp();
  const key = usePlayer((state) => state.current?.key);
  const [seconds, setSeconds] = useState(() => player.getState().currentTime());

  useEffect(() => {
    const read = () => setSeconds(player.getState().currentTime());
    read();
    if (key === undefined) return;
    const timer = setInterval(read, everyMs);
    return () => clearInterval(timer);
  }, [player, key, everyMs]);

  return seconds;
}
