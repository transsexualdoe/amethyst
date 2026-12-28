import { FILE_ALBUM_PREFIX, isIncomplete } from '@shared/files';
import type { Track } from '@shared/track';
import type { Collection } from '@/musickit/collections';
import type { MenuItem } from '@/stores/ui';
import type { App } from './stores';

const separator: MenuItem = { type: 'separator' };

interface TrackMenuOptions {
  /** Plays from this row on, in the list it was clicked in. */
  play: () => void;
  /** Used instead of adding the songs to Up Next, for songs already in it. */
  playNext?: () => void;
  playLast?: () => void;
  removeLabel?: string;
  remove?: () => void;
}

/** The menu for one or more selected songs. */
export function trackMenu(app: App, tracks: readonly Track[], options: TrackMenuOptions): MenuItem[] {
  const { actions, player } = app;
  const only = tracks.length === 1 ? tracks[0] : undefined;
  const catalogOnly = tracks.filter((track) => track.source === 'catalog');
  const { url } = only ?? {};
  const link: MenuItem[] = url
    ? [{ type: 'action', label: 'Copy Link', run: () => void actions.copyLink(url) }]
    : [];
  if (only && actions.isInWebPlayer(only)) {
    return [{ type: 'action', label: 'Show Apple Music', run: () => app.ui.getState().navigate({ view: 'web' }) }, ...link];
  }

  return [
    { type: 'action', label: 'Play', run: options.play },
    { type: 'action', label: 'Play Next', run: options.playNext ?? (() => void actions.playNext(tracks)) },
    { type: 'action', label: 'Play Last', run: options.playLast ?? (() => void actions.playLater(tracks)) },
    ...(only?.catalogId
      ? [{ type: 'action', label: 'Create Station', run: () => void player.getState().playStationFor(only) } as const]
      : []),
    separator,
    playlistMenu(app, tracks),
    ...(catalogOnly.length > 0
      ? [{ type: 'action', label: 'Add to Library', run: () => void actions.addToLibrary(catalogOnly) } as const]
      : []),
    ...(options.remove
      ? [{ type: 'action', label: options.removeLabel ?? 'Remove from Playlist', run: options.remove } as const]
      : []),
    ...(only
      ? ([
          separator,
          ...(only.source !== 'file' || only.libraryAlbumId
            ? [{ type: 'action', label: 'Go to Album', run: () => void actions.goToAlbum(only) } as const]
            : []),
          { type: 'action', label: 'Go to Artist', run: () => void actions.goToArtist(only) },
        ] as const)
      : []),
    ...(only ? detailsMenu(app, only) : []),
    ...link,
    ...pluginMenu(app, tracks),
  ];
}

/** What plugins added. */
function pluginMenu({ plugins }: App, tracks: readonly Track[]): MenuItem[] {
  const { menuItems } = plugins.getState();
  if (menuItems.length === 0) return [];
  return [separator, ...menuItems.map(({ name, run }): MenuItem => ({ type: 'action', label: name, run: () => run(tracks) }))];
}

/** For files whose details were looked up, or could be. */
function detailsMenu({ actions, settings }: App, track: Track): MenuItem[] {
  if (track.source !== 'file') return [];
  const { hasFoundDetails } = track;
  const canLookUp = settings.getState().settings.files.lookUp && isIncomplete(track);
  if (!hasFoundDetails && !canLookUp) return [];
  return [
    separator,
    hasFoundDetails
      ? { type: 'action', label: 'Remove Found Details', run: () => void actions.lookUpDetails(track, 'decline') }
      : { type: 'action', label: 'Look Up Details', run: () => void actions.lookUpDetails(track, 'again') },
  ];
}

/** The menu for an album, playlist, artist or station tile. */
export function collectionMenu(app: App, item: Collection): MenuItem[] {
  const { actions } = app;
  const { url } = item;
  const link: MenuItem[] = url
    ? [separator, { type: 'action', label: 'Copy Link', run: () => void actions.copyLink(url) }]
    : [];
  if (item.kind === 'artist') return [{ type: 'action', label: 'Open', run: () => actions.open(item) }, ...link];
  if (item.kind === 'station') return [{ type: 'action', label: 'Play', run: () => void actions.play(item) }, ...link];

  return [
    { type: 'action', label: 'Play', run: () => void actions.play(item) },
    { type: 'action', label: 'Shuffle', run: () => void actions.play(item, { shuffle: true }) },
    { type: 'action', label: 'Play Next', run: () => void actions.playNext(item) },
    { type: 'action', label: 'Play Last', run: () => void actions.playLater(item) },
    separator,
    playlistMenu(app, item),
    ...(item.source === 'catalog'
      ? [{ type: 'action', label: 'Add to Library', run: () => void actions.addToLibrary(item) } as const]
      : []),
    ...link,
  ];
}

/** The menu for a playlist in the sidebar or on its own page. */
export function playlistActionsMenu(
  app: App,
  playlist: { source: 'local' | 'library'; id: string; name: string },
): MenuItem[] {
  const { ui } = app;
  const { source, id, name } = playlist;
  const isLocal = source === 'local';
  return [
    {
      type: 'action',
      label: 'Rename…',
      run: () =>
        ui
          .getState()
          .openDialog(isLocal ? { type: 'rename-playlist', id, name } : { type: 'copy-playlist', reason: 'rename', id, name }),
    },
    {
      type: 'action',
      label: 'Delete…',
      isDangerous: true,
      run: () =>
        ui
          .getState()
          .openDialog(isLocal ? { type: 'delete-playlist', id, name } : { type: 'copy-playlist', reason: 'delete', id, name }),
    },
  ];
}

function playlistMenu(app: App, item: Collection | readonly Track[]): MenuItem {
  const { actions } = app;
  const local = app.playlists
    .getState()
    .local.map(({ id, name }) => ({ source: 'local' as const, id, name }));
  const apple = app.library
    .getState()
    .playlists.filter((playlist) => playlist.canEdit)
    .map(({ id, title }) => ({ source: 'library' as const, id, name: title }));
  // Apple's playlists cannot hold files.
  const hasFiles = Array.isArray(item)
    ? item.some((track: Track) => track.source === 'file')
    : (item as Collection).id.startsWith(FILE_ALBUM_PREFIX);
  const targets = [...local, ...(hasFiles ? [] : apple)].map(
    ({ source, id, name }): MenuItem => ({
      type: 'action',
      label: name,
      run: () => void actions.addToPlaylist({ source, id }, name, item),
    }),
  );
  return {
    type: 'submenu',
    label: 'Add to Playlist',
    items: [
      { type: 'action', label: 'New Playlist…', run: () => void actions.newPlaylistFrom(item) },
      ...(targets.length > 0 ? [separator, ...targets] : []),
    ],
  };
}
