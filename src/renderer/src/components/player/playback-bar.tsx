import { Ellipsis, Expand, ListMusic, type LucideIcon, Quote, Vibrate } from 'lucide-react';
import type { MouseEvent } from 'react';
import { trackMenu } from '@/app/menus';
import { useActions, useApp, usePlayer, useSettings, useUi } from '@/app/stores';
import { Gem } from '@/components/shell/gem';
import { Artwork } from '@/components/ui/artwork';
import { IconButton } from '@/components/ui/buttons';
import { Scrubber } from './scrubber';
import { Transport, VolumeControl } from './transport';

/** The bar that is always at the top. It doubles as the window's title bar. */
export function PlaybackBar() {
  const drawer = useUi((state) => state.drawer);
  const toggleDrawer = useUi((state) => state.toggleDrawer);
  const hasHaptics = useSettings((state) => state.settings.haptics.enabled);

  return (
    <header
      className="drag-window glass z-20 flex h-(--bar-height) shrink-0 items-center gap-5 border-b border-line pl-5 max-[1100px]:gap-2 max-[1100px]:pl-3"
      style={{ paddingRight: 'calc(var(--window-buttons) + 14px)' }}
    >
      <Transport />
      <NowPlayingDisplay />
      <div className="flex items-center gap-1">
        <VolumeControl className="w-16 xl:w-24" />
        {/* One above the other, which leaves the display its room. */}
        <div className="flex flex-col">
          <NamedButton icon={Quote} label="Lyrics" isOn={drawer === 'lyrics'} onClick={() => toggleDrawer('lyrics')} />
          <NamedButton icon={ListMusic} label="Up Next" isOn={drawer === 'queue'} onClick={() => toggleDrawer('queue')} />
        </div>
        {hasHaptics && (
          <IconButton
            icon={Vibrate}
            label="Haptics"
            isOn={drawer === 'haptics'}
            onClick={() => toggleDrawer('haptics')}
          />
        )}
      </div>
    </header>
  );
}

interface NamedButtonProps {
  icon: LucideIcon;
  label: string;
  isOn: boolean;
  onClick: () => void;
}

/** A switch for a panel, with its name beside the symbol. */
function NamedButton({ icon: Icon, label, isOn, onClick }: NamedButtonProps) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onClick}
      className={`no-drag flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs whitespace-nowrap transition active:scale-95 ${
        isOn ? 'text-accent hover:bg-accent/15' : 'text-dim hover:bg-fill-strong hover:text-ink'
      }`}
    >
      <Icon size={16} aria-hidden />
      {label}
    </button>
  );
}

/** The panel in the middle, after the display at the top of iTunes. */
function NowPlayingDisplay() {
  const app = useApp();
  const actions = useActions();
  const current = usePlayer((state) => state.current);
  const isPreview = usePlayer((state) => state.isPreview);
  const setNowPlayingOpen = useUi((state) => state.setNowPlayingOpen);
  const openMenu = useUi((state) => state.openMenu);

  if (!current) {
    return (
      <section
        aria-label="Now playing"
        className="mx-auto flex h-[52px] max-w-[620px] min-w-0 flex-1 items-center justify-center rounded-lg border border-line bg-white/[0.035]"
      >
        <Gem className="size-6 opacity-40" />
        <span className="sr-only">Nothing is playing</span>
      </section>
    );
  }

  const { track } = current;
  const showMenu = (x: number, y: number) =>
    openMenu({ x, y, items: trackMenu(app, [track], { play: () => void app.player.getState().seek(0) }) });
  const onContextMenu = (event: MouseEvent) => {
    event.preventDefault();
    showMenu(event.clientX, event.clientY);
  };
  const subtitle = [track.artist, track.album].filter(Boolean);
  const link = 'no-drag min-w-0 truncate rounded-sm hover:underline';

  return (
    <section
      aria-label="Now playing"
      className="group/display relative mx-auto flex h-[52px] max-w-[620px] min-w-0 flex-1 overflow-hidden rounded-lg border border-line bg-white/[0.055] shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]"
    >
      <button
        type="button"
        title="Open the full-screen player"
        aria-label="Open the full-screen player"
        onClick={() => setNowPlayingOpen(true)}
        onContextMenu={onContextMenu}
        className="no-drag group/art relative shrink-0 focus-visible:-outline-offset-2"
      >
        <Artwork artwork={track.artwork} size={50} className="size-[50px]" />
        <span className="absolute inset-0 flex items-center justify-center bg-black/55 opacity-0 transition-opacity group-hover/art:opacity-100 group-focus-visible/art:opacity-100">
          <Expand size={18} aria-hidden />
        </span>
      </button>

      <div className="flex min-w-0 flex-1 flex-col justify-center px-3 pt-0.5">
        <div className="flex min-w-0 items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void actions.goToAlbum(track)}
            onContextMenu={onContextMenu}
            className={`${link} font-semibold`}
          >
            {track.title}
          </button>
          {isPreview && (
            <span
              title="Only a preview is playing. Sign in with a subscription to hear the full song."
              className="shrink-0 rounded bg-accent/25 px-1 text-2xs font-semibold text-accent-ink"
            >
              PREVIEW
            </span>
          )}
        </div>
        <p className="flex min-w-0 justify-center text-xs text-dim">
          <button
            type="button"
            onClick={() => void actions.goToArtist(track)}
            onContextMenu={onContextMenu}
            className={link}
          >
            {subtitle.join(' — ')}
          </button>
        </p>
        <Scrubber />
      </div>

      <span className="absolute top-1 right-1 rounded-lg bg-raised/85 opacity-0 transition-opacity group-hover/display:opacity-100 has-focus-visible:opacity-100">
        <IconButton
          icon={Ellipsis}
          label="More about this song"
          size={14}
          aria-haspopup="menu"
          onClick={(event) => {
            const { left, bottom } = event.currentTarget.getBoundingClientRect();
            showMenu(left, bottom + 6);
          }}
        />
      </span>
    </section>
  );
}
