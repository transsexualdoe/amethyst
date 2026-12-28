import type { Artwork as ArtworkInfo, Track } from '@shared/track';
import { Ellipsis, Play } from 'lucide-react';
import type { MouseEvent } from 'react';
import { collectionMenu, trackMenu } from '@/app/menus';
import { useActions, useApp, useUi } from '@/app/stores';
import { Artwork } from '@/components/ui/artwork';
import { formatYear } from '@/lib/format';
import type { Collection } from '@/musickit/collections';
import type { MenuItem } from '@/stores/ui';

interface TileProps {
  item: Collection;
  /** Width on screen in pixels, to choose the size of the image. */
  size?: number;
  /** Shows the year instead of the artist, on the artist's own page. */
  showYear?: boolean;
}

/** An album, playlist, artist or station: click to open it, or play it straight away. */
export function Tile({ item, size, showYear = false }: TileProps) {
  const app = useApp();
  const actions = useActions();
  const isArtist = item.kind === 'artist';
  const subtitle = subtitleOf(item, showYear);
  return (
    <TileFrame
      title={item.title}
      subtitle={subtitle}
      label={`${item.title}, ${subtitle || kindOf(item)}`}
      artwork={item.artwork}
      size={size}
      isRound={isArtist}
      menu={() => collectionMenu(app, item)}
      onOpen={() => actions.open(item)}
      onPlay={isArtist ? undefined : () => void actions.play(item)}
    />
  );
}

interface SongTileProps {
  song: Track;
  /** The songs that play after it. */
  among: readonly Track[];
  size?: number;
}

/** A song that is on no album, so there is no page to open: it plays. */
export function SongTile({ song, among, size }: SongTileProps) {
  const app = useApp();
  const play = () => void app.player.getState().playTracks(among, { startIndex: among.indexOf(song) });
  return (
    <TileFrame
      title={song.title}
      subtitle={song.artist}
      label={`${song.title}, ${song.artist}`}
      artwork={song.artwork}
      size={size}
      menu={() => trackMenu(app, [song], { play })}
      onOpen={play}
      onPlay={play}
    />
  );
}

interface TileFrameProps {
  title: string;
  subtitle: string;
  /** For screen readers. */
  label: string;
  artwork: ArtworkInfo | undefined;
  size?: number;
  isRound?: boolean;
  menu: () => MenuItem[];
  onOpen: () => void;
  onPlay?: () => void;
}

function TileFrame({ title, subtitle, label, artwork, size = 176, isRound = false, menu, onOpen, onPlay }: TileFrameProps) {
  const openMenu = useUi((state) => state.openMenu);
  const overlayButton =
    'absolute bottom-2 z-10 flex size-8 items-center justify-center rounded-full bg-black/55 text-white opacity-0 backdrop-blur-md transition group-focus-within/tile:opacity-100 group-hover/tile:opacity-100 hover:bg-accent active:scale-90 phone:hidden';

  const showMenu = (event: MouseEvent) => {
    event.preventDefault();
    openMenu({ x: event.clientX, y: event.clientY, items: menu() });
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the “More” button opens the same menu
    <article className={`group/tile min-w-0 ${isRound ? 'text-center' : ''}`} onContextMenu={showMenu}>
      <div className="relative">
        <button
          type="button"
          aria-label={label}
          onClick={onOpen}
          className={`block w-full transition duration-200 ease-soft group-hover/tile:brightness-90 ${isRound ? 'rounded-full' : 'rounded-lg'}`}
        >
          <Artwork
            artwork={artwork}
            size={size}
            isRound={isRound}
            className={`w-full shadow-[0_10px_26px_-12px_rgb(0_0_0/0.9)] ${isRound ? '' : 'rounded-lg'}`}
          />
        </button>
        {onPlay && (
          <>
            <button type="button" aria-label={`Play ${title}`} onClick={onPlay} className={`${overlayButton} left-2`}>
              <Play size={15} fill="currentColor" aria-hidden className="translate-x-px" />
            </button>
            <button
              type="button"
              aria-label={`More about ${title}`}
              aria-haspopup="menu"
              onClick={showMenu}
              className={`${overlayButton} right-2`}
            >
              <Ellipsis size={16} aria-hidden />
            </button>
          </>
        )}
      </div>
      <p className="mt-2 truncate font-medium">{title}</p>
      <p className="h-[18px] truncate text-dim phone:h-5 phone:text-sm">{subtitle}</p>
    </article>
  );
}

function subtitleOf(item: Collection, showYear: boolean): string {
  switch (item.kind) {
    case 'album':
      return showYear ? formatYear(item.releaseDate) : item.artist;
    case 'playlist':
      return item.curator ?? '';
    case 'station':
      return item.subtitle ?? (item.live ? 'Live radio' : '');
    case 'artist':
      return item.genre ?? '';
  }
}

function kindOf(item: Collection): string {
  return item.kind;
}
