import { AudioLines, MicVocal, TriangleAlert } from 'lucide-react';
import { memo, type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { usePlayer, useUi } from '@/app/stores';
import { Button } from '@/components/ui/buttons';
import { EmptyState, Spinner } from '@/components/ui/feedback';
import { useLyrics } from '@/hooks/use-lyrics';
import { usePlaybackTime } from '@/hooks/use-playback-time';
import { activeLineIndex, addInterludes, type LyricLine, type Lyrics } from '@/lyrics/model';
import type { LyricsResult } from '@/lyrics/source';

/** Lines light up slightly early, which looks more in time than being exact. */
const LEAD_MS = 150;
/** After scrolling by hand, the lyrics leave the listener alone for this long. */
const HANDS_OFF_MS = 4_000;
const READING_LINE = 0.36;

export function LyricsPanel() {
  const trackId = usePlayer((state) => state.current?.track.id);
  const { result, retry } = useLyrics();

  if (trackId === undefined) {
    return <EmptyState icon={MicVocal} title="Lyrics appear here">Play a song to follow along.</EmptyState>;
  }
  if (!result) {
    return (
      <div className="m-auto animate-[fade_200ms_400ms_backwards]">
        <Spinner label="Looking for lyrics" />
      </div>
    );
  }
  if (result.state === 'found') return <LyricsText key={trackId} lyrics={result.lyrics} source={result.source} />;
  return <NoLyrics result={result} onRetry={retry} />;
}

function NoLyrics({ result, onRetry }: { result: Exclude<LyricsResult, { state: 'found' }>; onRetry: () => void }) {
  const openDialog = useUi((state) => state.openDialog);
  if (result.state === 'instrumental') {
    return <EmptyState icon={AudioLines} title="Instrumental">This song has no words.</EmptyState>;
  }
  if (result.state === 'failed') {
    return (
      <EmptyState
        icon={TriangleAlert}
        title="Lyrics could not be loaded"
        action={<Button onClick={onRetry}>Try Again</Button>}
      />
    );
  }
  if (result.lrclibAllowed) {
    return <EmptyState icon={MicVocal} title="No lyrics found">Neither Apple nor LRCLIB has this song’s lyrics.</EmptyState>;
  }
  return (
    <EmptyState
      icon={MicVocal}
      title="No lyrics from Apple"
      action={<Button onClick={() => openDialog({ type: 'settings' })}>Open Settings</Button>}
    >
      Apple rarely shares lyrics with other apps. You can turn on LRCLIB, a free community collection, in Settings.
    </EmptyState>
  );
}

interface LyricsTextProps {
  lyrics: Lyrics;
  source: string;
  isLarge?: boolean;
}

export function LyricsText({ lyrics, source, isLarge = false }: LyricsTextProps) {
  const credit = <p className="pt-10 text-xs font-normal text-faint">Lyrics from {source}</p>;
  if (lyrics.kind === 'synced') return <SyncedLyrics lines={lyrics.lines} isLarge={isLarge} credit={credit} />;
  return (
    <div className={`h-full w-full overflow-y-auto px-6 py-6 select-text ${isLarge ? 'text-xl' : 'text-lg'}`}>
      {lyrics.lines.map(({ text }, index) => (
        <p key={index} className="min-h-[1em] py-1 text-ink/85">
          {text}
        </p>
      ))}
      {credit}
    </div>
  );
}

function SyncedLyrics({ lines, isLarge, credit }: { lines: LyricLine[]; isLarge: boolean; credit: ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const timeMs = usePlaybackTime(80) * 1_000 + LEAD_MS;
  const rows = useMemo(() => addInterludes(lines), [lines]);
  const active = activeLineIndex(rows, timeMs);
  const seek = usePlayer((state) => state.seek);
  const isReading = useHandsOff(area);

  useEffect(() => {
    const element = area.current;
    if (!element || isReading) return;
    const line = element.querySelector<HTMLElement>(`[data-line="${Math.max(active, 0)}"]`);
    if (!line) return;
    element.scrollTo({ top: line.offsetTop - element.clientHeight * READING_LINE, behavior: 'smooth' });
  }, [active, isReading]);

  return (
    <div
      ref={area}
      data-testid="synced-lyrics"
      className={`relative h-full w-full overflow-y-auto scrollbar-none mask-[linear-gradient(transparent,black_12%,black_80%,transparent)] ${
        isLarge ? 'px-8 text-[30px] leading-[1.22]' : 'px-5 text-[21px] leading-[1.25]'
      }`}
    >
      <div className="h-[30%]" />
      {rows.map((line, index) => (
        <Line
          key={index}
          index={index}
          line={line}
          state={index === active ? 'active' : index < active ? 'past' : 'coming'}
          // Only the active line has to follow the clock.
          timeMs={index === active ? timeMs : 0}
          onSeek={seek}
        />
      ))}
      {credit}
      <div className="h-[55%]" />
    </div>
  );
}

interface LineProps {
  index: number;
  line: LyricLine;
  state: 'active' | 'past' | 'coming';
  timeMs: number;
  onSeek: (seconds: number) => Promise<void>;
}

const Line = memo(function Line({ index, line, state, timeMs, onSeek }: LineProps) {
  const isActive = state === 'active';
  const content = line.text ? <Words line={line} isActive={isActive} timeMs={timeMs} /> : <Break line={line} timeMs={timeMs} />;
  // A break is only worth showing while it lasts.
  if (!line.text && !isActive) return <div data-line={index} />;

  return (
    <button
      type="button"
      data-line={index}
      aria-current={isActive || undefined}
      onClick={() => void onSeek(line.startMs / 1_000)}
      className={`-mx-3 block w-[calc(100%+1.5rem)] origin-left rounded-xl px-3 py-2 text-left font-bold tracking-tight text-balance transition-[opacity,transform,background-color] duration-300 hover:bg-fill ${
        isActive ? 'scale-100 opacity-100' : `scale-[0.97] hover:opacity-80 ${state === 'past' ? 'opacity-30' : 'opacity-40'}`
      }`}
    >
      {content}
    </button>
  );
});

function Words({ line, isActive, timeMs }: { line: LyricLine; isActive: boolean; timeMs: number }) {
  if (!line.words || !isActive) return line.text;
  return line.words.map((word, index) => (
    <span
      key={index}
      className={`transition-[opacity,text-shadow] duration-200 ${
        timeMs >= word.startMs ? 'opacity-100 [text-shadow:0_0_22px_rgb(168_85_247/0.75)]' : 'opacity-40'
      }`}
    >
      {word.text}
    </span>
  ));
}

/** Three dots that fill up while the music plays on without singing. */
function Break({ line, timeMs }: { line: LyricLine; timeMs: number }) {
  const progress = (timeMs - line.startMs) / (line.endMs - line.startMs);
  return (
    <span role="img" aria-label="Instrumental break" className="flex gap-2 py-2">
      {[0, 1, 2].map((dot) => (
        <span
          key={dot}
          className="size-3 rounded-full bg-accent-ink transition-opacity duration-300"
          style={{ opacity: 0.2 + 0.8 * Math.min(Math.max(progress * 3 - dot, 0), 1) }}
        />
      ))}
    </span>
  );
}

/** Whether the listener has scrolled by hand a moment ago. */
function useHandsOff(area: RefObject<HTMLElement | null>): boolean {
  const [isReading, setReading] = useState(false);
  useEffect(() => {
    const element = area.current;
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pause = () => {
      setReading(true);
      clearTimeout(timer);
      timer = setTimeout(() => setReading(false), HANDS_OFF_MS);
    };
    element.addEventListener('wheel', pause, { passive: true });
    element.addEventListener('touchmove', pause, { passive: true });
    return () => {
      clearTimeout(timer);
      element.removeEventListener('wheel', pause);
      element.removeEventListener('touchmove', pause);
    };
  }, [area]);
  return isReading;
}
