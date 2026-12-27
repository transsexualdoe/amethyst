import { ChevronDown } from 'lucide-react';
import { type CSSProperties, useEffect, useRef } from 'react';
import { useActions, usePlayer, useUi } from '@/app/stores';
import { StopDevices } from '@/components/haptics/stop-devices';
import { Artwork } from '@/components/ui/artwork';
import { IconButton } from '@/components/ui/buttons';
import { useLyrics } from '@/hooks/use-lyrics';
import { artworkUrl } from '@/musickit/mappers';
import { LyricsText } from './lyrics';
import { Scrubber } from './scrubber';
import { Transport, VolumeControl } from './transport';

/** The full-screen player: big artwork in a purple glow, with the lyrics beside it. */
export function NowPlaying() {
  const isOpen = useUi((state) => state.isNowPlayingOpen);
  const hasSong = usePlayer((state) => state.current !== null);
  return isOpen && hasSong ? <FullScreenPlayer /> : null;
}

function FullScreenPlayer() {
  const actions = useActions();
  const track = usePlayer((state) => state.current!.track);
  const isPlaying = usePlayer((state) => state.status === 'playing');
  const close = useUi((state) => state.setNowPlayingOpen);
  const openDialog = useUi((state) => state.openDialog);
  const { result } = useLyrics();
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement;
    closeButton.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  const lyrics = result?.state === 'found' ? result : null;
  const backdrop = artworkUrl(track.artwork, 160);
  // The glow is the app's purple, tinted by the album it belongs to.
  const glow = track.artwork?.bgColor
    ? `color-mix(in oklab, var(--accent) 74%, #${track.artwork.bgColor})`
    : 'var(--accent)';
  const link = 'max-w-full truncate rounded hover:underline';

  return (
    <section
      aria-label="Full-screen player"
      className="fixed inset-0 z-30 flex animate-rise flex-col overflow-hidden bg-canvas"
      style={{ '--glow': glow } as CSSProperties}
    >
      <div className="now-playing-backdrop" aria-hidden>
        {backdrop && <img key={backdrop} src={backdrop} alt="" />}
      </div>

      <header
        className="drag-window relative flex h-14 shrink-0 items-center justify-between pl-5"
        style={{ paddingRight: 'calc(var(--window-buttons) + 14px)' }}
      >
        <IconButton
          ref={closeButton}
          icon={ChevronDown}
          label="Close the full-screen player"
          size={22}
          onClick={() => close(false)}
        />
        <StopDevices />
      </header>

      <div
        className={`relative grid min-h-0 flex-1 items-center px-10 pb-8 transition-[grid-template-columns] duration-500 ease-soft ${
          lyrics ? 'grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]' : 'grid-cols-[minmax(0,1fr)_minmax(0,0fr)]'
        }`}
      >
        <div className="mx-auto flex w-full max-w-[min(26rem,52vh)] min-w-0 flex-col gap-6 short:gap-3">
          <div className="relative short:mx-auto short:w-[36vh]">
            <div className="now-playing-glow" data-playing={isPlaying || undefined} aria-hidden />
            <Artwork
              artwork={track.artwork}
              size={420}
              className={`relative w-full rounded-2xl shadow-[0_24px_50px_-24px_rgb(0_0_0/0.8)] transition-transform duration-500 ease-soft ${
                isPlaying ? '' : 'scale-[0.94]'
              }`}
            />
          </div>
          <div className="flex min-w-0 flex-col items-center text-center">
            <button type="button" onClick={() => void actions.goToAlbum(track)} className={`${link} text-2xl font-bold tracking-tight`}>
              {track.title}
            </button>
            <button type="button" onClick={() => void actions.goToArtist(track)} className={`${link} text-lg text-accent-ink`}>
              {track.artist}
            </button>
            {track.album && <p className="max-w-full truncate text-dim">{track.album}</p>}
          </div>
          <Scrubber timeClassName="text-xs" />
          <div className="flex flex-col items-center gap-5 short:gap-2">
            <Transport size="large" />
            <VolumeControl className="w-52" />
          </div>
          {result?.state === 'none' && (
            <p className="text-center text-sm text-faint">
              No lyrics for this song.{' '}
              {!result.lrclibAllowed && (
                <button
                  type="button"
                  onClick={() => openDialog({ type: 'settings' })}
                  className="rounded text-accent-ink hover:underline"
                >
                  Other sources are in Settings
                </button>
              )}
            </p>
          )}
        </div>
        <div className="h-full min-h-0 min-w-0 overflow-hidden">
          {lyrics && <LyricsText key={track.id} lyrics={lyrics.lyrics} source={lyrics.source} isLarge />}
        </div>
      </div>
    </section>
  );
}
