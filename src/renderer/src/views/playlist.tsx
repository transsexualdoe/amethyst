import { HardDrive, ListMusic } from 'lucide-react';
import { collectionMenu, playlistActionsMenu } from '@/app/menus';
import { useActions, useApp, useDevice, usePlaylists, useUi } from '@/app/stores';
import { Cover, Hero, HeroSkeleton, PlaylistCover } from '@/components/library/hero';
import { Centered } from '@/components/ui/centered';
import { TrackTable } from '@/components/library/track-table';
import { Page } from '@/components/shell/page';
import { EmptyState, Problem } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';

const COLUMNS = ['title', 'time', 'artist', 'album', 'plays'] as const;

export function PlaylistView({ id, source }: { id: string; source: 'catalog' | 'library' | 'local' }) {
  return source === 'local' ? <LocalPlaylistView id={id} /> : <ApplePlaylistView id={id} source={source} />;
}

/** A playlist kept on this computer, where everything can be changed. */
function LocalPlaylistView({ id }: { id: string }) {
  const app = useApp();
  const playlist = usePlaylists((state) => state.local.find((candidate) => candidate.id === id));
  const device = useDevice();
  const removeAt = usePlaylists((state) => state.removeAt);

  if (!playlist) {
    return (
      <Centered>
        <EmptyState icon={ListMusic} title="This playlist was deleted" />
      </Centered>
    );
  }
  const { name, tracks } = playlist;
  return (
    <Page label={name}>
      <Hero
        artwork={<PlaylistCover tracks={tracks} />}
        title={name}
        byline={
          <span className="inline-flex items-center gap-1.5 text-base text-dim">
            <HardDrive size={14} aria-hidden /> Kept on this {device}
          </span>
        }
        tracks={tracks}
        menu={() => playlistActionsMenu(app, { source: 'local', id, name })}
      />
      {tracks.length === 0 ? (
        <EmptyPlaylist />
      ) : (
        <TrackTable
          label={name}
          tracks={tracks}
          columns={COLUMNS}
          numbers="position"
          showArtwork
          onRemove={(positions) => removeAt(id, positions)}
        />
      )}
    </Page>
  );
}

function ApplePlaylistView({ id, source }: { id: string; source: 'catalog' | 'library' }) {
  const app = useApp();
  const actions = useActions();
  const openDialog = useUi((state) => state.openDialog);
  // Adding songs raises the revision, which loads the playlist again.
  const revision = usePlaylists((state) => state.revision);
  const { data, error, reload } = useRemote(`playlist:${source}:${id}:${revision}`, (signal) =>
    app.catalog.playlist(id, source, signal),
  );

  if (error) {
    return (
      <Centered>
        <Problem error={error} onRetry={reload} />
      </Centered>
    );
  }
  if (!data) {
    return (
      <Page label="Playlist">
        <HeroSkeleton />
      </Page>
    );
  }

  const { playlist, tracks } = data;
  const name = playlist.title;
  return (
    <Page label={name}>
      <Hero
        artwork={playlist.artwork ? <Cover artwork={playlist.artwork} /> : <PlaylistCover tracks={tracks} />}
        title={name}
        byline={playlist.curator}
        notes={playlist.description}
        tracks={tracks}
        menu={() => [
          ...collectionMenu(app, playlist),
          ...(source === 'library'
            ? [{ type: 'separator' } as const, ...playlistActionsMenu(app, { source, id, name })]
            : []),
        ]}
        onAdd={source === 'catalog' ? () => void actions.addToLibrary(playlist) : undefined}
      />
      {tracks.length === 0 ? (
        <EmptyPlaylist />
      ) : (
        <TrackTable
          label={name}
          tracks={tracks}
          columns={COLUMNS}
          numbers="position"
          showArtwork
          {...(source === 'library' &&
            playlist.canEdit && {
              onRemove: () => openDialog({ type: 'copy-playlist', reason: 'remove-songs', id, name }),
            })}
        />
      )}
    </Page>
  );
}

function EmptyPlaylist() {
  const device = useDevice();
  return (
    <EmptyState icon={ListMusic} title="No songs yet">
      {device === 'phone' ? 'Hold' : 'Right-click'} a song anywhere and choose “Add to Playlist”.
    </EmptyState>
  );
}
