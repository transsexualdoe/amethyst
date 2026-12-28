import { ChevronDown, Ellipsis, ListMusic, Quote } from 'lucide-react';
import { type CSSProperties, type TouchEvent, useRef, useState } from 'react';
import { trackMenu } from '@/app/menus';
import { useActions, useApp, usePlayer, useUi } from '@/app/stores';
import { LyricsPanel } from '@/components/player/lyrics';
import { QueuePanel } from '@/components/player/queue';
import { Scrubber } from '@/components/player/scrubber';
import { Transport } from '@/components/player/transport';
import { Artwork } from '@/components/ui/artwork';
import { IconButton } from '@/components/ui/buttons';
import { artworkUrl } from '@/musickit/mappers';

/** How far a finger has to pull the player down to close it. */
const CLOSE_PX = 110;

/** The song over the whole screen, with its cover, its lyrics or what comes next. */
export function PhonePlayer() {
  const isOpen = useUi((state) => state.isNowPlayingOpen);
  const hasSong = usePlayer((state) => state.current !== null);
  return isOpen && hasSong ? <Player /> : null;
}

function Player() {
  const track = usePlayer((state) => state.current!.track);
  const isPlaying = usePlayer((state) => state.status === 'playing');
  const drawer = useUi((state) => state.drawer);
  const toggleDrawer = useUi((state) => state.toggleDrawer);
  const close = useUi((state) => state.setNowPlayingOpen);
  const pull = usePull(() => close(false));
  const backdrop = artworkUrl(track.artwork, 160);
  const glow = track.artwork?.bgColor
    ? `color-mix(in oklab, var(--accent) 74%, #${track.artwork.bgColor})`
    : 'var(--accent)';

  return (
    <section
      aria-label="Full-screen player"
      className="fixed inset-0 z-30 flex animate-rise flex-col overflow-hidden bg-canvas pt-(--inset-top) pb-(--inset-bottom)"
      style={{ '--glow': glow, translate: `0 ${pull.distance}px` } as CSSProperties}
    >
      <div className="now-playing-backdrop" aria-hidden>
        {backdrop && <img key={backdrop} src={backdrop} alt="" />}
      </div>

      <header className="relative flex h-14 shrink-0 items-center justify-between px-2" {...pull.handlers}>
        <IconButton icon={ChevronDown} label="Close the full-screen player" size={28} onClick={() => close(false)} />
        <span aria-hidden className="h-1 w-10 rounded-full bg-white/25" />
        <MoreButton />
      </header>

      {drawer === 'lyrics' || drawer === 'queue' ? (
        <div className="relative flex min-h-0 flex-1 flex-col">
          {drawer === 'lyrics' && <SmallTitle />}
          <div className="flex min-h-0 flex-1">{drawer === 'lyrics' ? <LyricsPanel /> : <QueuePanel />}</div>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col justify-center px-7" {...pull.handlers}>
          <div className="relative mx-auto w-full max-w-[min(24rem,46vh)]">
            <div className="now-playing-glow" data-playing={isPlaying || undefined} aria-hidden />
            <Artwork
              artwork={track.artwork}
              size={420}
              className={`relative w-full rounded-2xl shadow-[0_24px_50px_-24px_rgb(0_0_0/0.8)] transition-transform duration-500 ease-soft ${
                isPlaying ? '' : 'scale-[0.92]'
              }`}
            />
          </div>
          <Title />
        </div>
      )}

      <div className="relative flex shrink-0 flex-col gap-4 px-6 pt-3 pb-3">
        <Scrubber timeClassName="text-xs" />
        <Transport size="large" />
        <div className="flex justify-around">
          <IconButton icon={Quote} label="Lyrics" size={22} isOn={drawer === 'lyrics'} onClick={() => toggleDrawer('lyrics')} />
          <IconButton icon={ListMusic} label="Up Next" size={22} isOn={drawer === 'queue'} onClick={() => toggleDrawer('queue')} />
        </div>
      </div>
    </section>
  );
}

function Title() {
  const actions = useActions();
  const { title, artist, album } = usePlayer((state) => state.current!.track);
  const track = usePlayer((state) => state.current!.track);
  return (
    <div className="mt-8 min-w-0">
      <button type="button" onClick={() => void actions.goToAlbum(track)} className="block max-w-full truncate text-2xl font-bold tracking-tight">
        {title}
      </button>
      <button type="button" onClick={() => void actions.goToArtist(track)} className="mt-0.5 block max-w-full truncate text-lg text-accent-ink">
        {artist}
      </button>
      {album && <p className="truncate text-dim">{album}</p>}
    </div>
  );
}

/** Above the lyrics, where there is no room for the cover. */
function SmallTitle() {
  const { title, artist, artwork } = usePlayer((state) => state.current!.track);
  return (
    <div className="flex shrink-0 items-center gap-3 px-5 pb-2">
      <Artwork artwork={artwork} size={48} className="size-12 rounded-lg" />
      <div className="min-w-0">
        <p className="truncate font-semibold">{title}</p>
        <p className="truncate text-sm text-accent-ink">{artist}</p>
      </div>
    </div>
  );
}

function MoreButton() {
  const app = useApp();
  const track = usePlayer((state) => state.current!.track);
  const openMenu = useUi((state) => state.openMenu);
  return (
    <IconButton
      icon={Ellipsis}
      label="More about this song"
      size={24}
      aria-haspopup="menu"
      onClick={() =>
        openMenu({ x: 0, y: 0, items: trackMenu(app, [track], { play: () => void app.player.getState().seek(0) }) })
      }
    />
  );
}

/** Lets a finger pull something down until it closes. */
function usePull(onClose: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const [distance, setDistance] = useState(0);
  const end = () => {
    if (distance > CLOSE_PX) onClose();
    start.current = null;
    setDistance(0);
  };
  return {
    distance,
    handlers: {
      onTouchStart: ({ touches }: TouchEvent) => {
        const touch = touches[0];
        start.current = touch && touches.length === 1 ? { x: touch.clientX, y: touch.clientY } : null;
      },
      onTouchMove: ({ touches }: TouchEvent) => {
        const touch = touches[0];
        if (!start.current || !touch) return;
        const down = touch.clientY - start.current.y;
        const aside = Math.abs(touch.clientX - start.current.x);
        if (distance > 0 || down > aside) setDistance(Math.max(down, 0));
      },
      onTouchEnd: end,
      onTouchCancel: () => {
        start.current = null;
        setDistance(0);
      },
    },
  };
}
