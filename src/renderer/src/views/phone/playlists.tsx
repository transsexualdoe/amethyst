import type { LocalPlaylist } from '@shared/local-playlists';
import { Ellipsis, ListMusic, Plus } from 'lucide-react';
import { playlistActionsMenu } from '@/app/menus';
import { useApp, usePlaylists, useUi } from '@/app/stores';
import { PlaylistCover } from '@/components/library/hero';
import { Page, PageHeader } from '@/components/shell/page';
import { Button, IconButton } from '@/components/ui/buttons';
import { EmptyState } from '@/components/ui/feedback';
import { formatCount } from '@/lib/format';

export function PhonePlaylistsView() {
  const playlists = usePlaylists((state) => state.local);
  const openDialog = useUi((state) => state.openDialog);
  const add = () => openDialog({ type: 'new-playlist', tracks: [] });
  return (
    <Page label="Playlists">
      <PageHeader title="Playlists">
        <IconButton icon={Plus} label="New playlist" size={26} onClick={add} />
      </PageHeader>
      {playlists.length === 0 ? (
        <EmptyState
          icon={ListMusic}
          title="No playlists yet"
          action={
            <Button variant="primary" icon={Plus} onClick={add}>
              New Playlist
            </Button>
          }
        >
          Put songs together in any order you like.
        </EmptyState>
      ) : (
        <ul>
          {playlists.map((playlist) => (
            <PlaylistRow key={playlist.id} playlist={playlist} />
          ))}
        </ul>
      )}
    </Page>
  );
}

function PlaylistRow({ playlist: { id, name, tracks } }: { playlist: LocalPlaylist }) {
  const app = useApp();
  const navigate = useUi((state) => state.navigate);
  const openMenu = useUi((state) => state.openMenu);
  const showMenu = () => openMenu({ x: 0, y: 0, items: playlistActionsMenu(app, { source: 'local', id, name }) });
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the dots open the same menu
    <li
      className="flex items-center pr-1"
      onContextMenu={(event) => {
        event.preventDefault();
        showMenu();
      }}
    >
      <button
        type="button"
        onClick={() => navigate({ view: 'playlist', id, source: 'local' })}
        className="flex h-20 min-w-0 flex-1 items-center gap-4 pl-4 text-left active:bg-fill"
      >
        <span className="w-15 shrink-0">
          <PlaylistCover tracks={tracks} />
        </span>
        <span className="min-w-0">
          <span className="block truncate font-medium">{name}</span>
          <span className="block text-sm text-dim">{formatCount(tracks.length, 'song')}</span>
        </span>
      </button>
      <IconButton icon={Ellipsis} label={`More about ${name}`} size={20} aria-haspopup="menu" onClick={showMenu} />
    </li>
  );
}
