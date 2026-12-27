import { useCallback, useEffect, useState } from 'react';
import type { Track } from '@shared/track';
import { useApp, usePlayer, useSettings } from '@/app/stores';
import type { LyricsResult } from '@/lyrics/source';

/** The lyrics of the current song. `result` is `null` while looking for them. */
export function useLyrics(): { result: LyricsResult | null; retry: () => void } {
  const { lyrics } = useApp();
  const track = usePlayer((state) => state.current?.track);
  const useLrclib = useSettings((state) => state.settings.lyrics.useLrclib);
  const [answer, setAnswer] = useState<{ track: Track; result: LyricsResult } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!track) return;
    const controller = new AbortController();
    void lyrics.find(track, useLrclib, controller.signal).then((result) => {
      if (!controller.signal.aborted) setAnswer({ track, result });
    });
    return () => controller.abort();
  }, [lyrics, track, useLrclib, attempt]);

  const retry = useCallback(() => {
    setAnswer(null);
    setAttempt((count) => count + 1);
  }, []);

  return { result: answer?.track === track ? (answer?.result ?? null) : null, retry };
}
