import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import { forgetPage, savedPage, savePage } from '@/lib/page-cache';
import { type MusicError, toMusicError } from '@/musickit/errors';

export interface Remote<T> {
  data: T | undefined;
  /** Set only when there is nothing to show instead. */
  error: MusicError | null;
  /** `data` still belongs to the key before this one. */
  isOutdated: boolean;
  reload: () => void;
}

interface RemoteOptions {
  /** Shows the previous data until the new data is there, for results that change while typing. */
  keepPrevious?: boolean;
  /** Waits before asking Apple. */
  delayMs?: number;
}

interface RemoteState<T> {
  key: string;
  data: T | undefined;
  error: MusicError | null;
}

const FRESH_MS = 5 * 60_000;

/**
 * Loads what a page shows. Going back to a page shows it at once, and loads it
 * again in the background if it is more than a few minutes old. Pass `null` as
 * the key to load nothing.
 */
export function useRemote<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
  { keepPrevious = false, delayMs = 0 }: RemoteOptions = {},
): Remote<T> {
  const [state, setState] = useState<RemoteState<T>>({ key: '', data: undefined, error: null });
  const [attempt, setAttempt] = useState(0);
  const saved = key === null ? undefined : savedPage<T>(key);

  const start = useEffectEvent(async (wanted: string, signal: AbortSignal) => {
    try {
      const data = await load(signal);
      if (signal.aborted) return;
      savePage(wanted, data);
      setState({ key: wanted, data, error: null });
    } catch (error) {
      if (!signal.aborted) setState({ key: wanted, data: saved?.data, error: toMusicError(error) });
    }
  });

  useEffect(() => {
    if (key === null) return;
    const page = savedPage<T>(key);
    if (page && Date.now() - page.loadedAt < FRESH_MS) return;
    const controller = new AbortController();
    const timer = setTimeout(() => void start(key, controller.signal), delayMs);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, attempt, delayMs]);

  const reload = useCallback(() => {
    if (key !== null) forgetPage(key);
    setState({ key: '', data: undefined, error: null });
    setAttempt((count) => count + 1);
  }, [key]);

  if (key !== null && state.key === key) {
    const { data, error } = state;
    return { data, error: data === undefined ? error : null, isOutdated: false, reload };
  }
  if (saved) return { data: saved.data, error: null, isOutdated: false, reload };
  const data = keepPrevious && key !== null ? state.data : undefined;
  return { data, error: null, isOutdated: data !== undefined, reload };
}
