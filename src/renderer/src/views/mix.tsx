import { ListPlus, Sparkles } from 'lucide-react';
import { useActions, useUi } from '@/app/stores';
import { Hero, PlaylistCover } from '@/components/library/hero';
import { TrackTable } from '@/components/library/track-table';
import { Page } from '@/components/shell/page';
import { Button } from '@/components/ui/buttons';
import { Centered } from '@/components/ui/centered';
import { EmptyState } from '@/components/ui/feedback';
import { useMixes } from '@/hooks/use-mixes';

const COLUMNS = ['title', 'time', 'artist', 'album', 'plays'] as const;

/** One mix. It changes by itself, so songs cannot be taken out, but a copy can be kept. */
export function MixView({ id }: { id: string }) {
  const actions = useActions();
  const navigate = useUi((state) => state.navigate);
  const mix = useMixes().find((candidate) => candidate.id === id);

  if (!mix) {
    return (
      <Centered>
        <EmptyState
          icon={Sparkles}
          title="This mix is not here right now"
          action={<Button onClick={() => navigate({ view: 'mixes' })}>Your Mixes</Button>}
        >
          Mixes come and go with what you listen to.
        </EmptyState>
      </Centered>
    );
  }

  const { title, description, tracks } = mix;
  return (
    <Page label={title}>
      <Hero
        artwork={<PlaylistCover tracks={tracks} />}
        title={title}
        byline={<span className="text-base text-dim">{description}</span>}
        tracks={tracks}
        action={
          <Button icon={ListPlus} onClick={() => void actions.createPlaylist({ name: title, place: 'local', tracks })}>
            Save as Playlist
          </Button>
        }
        menu={() => [
          { type: 'action', label: 'Play Next', run: () => void actions.playNext(tracks) },
          { type: 'action', label: 'Play Last', run: () => void actions.playLater(tracks) },
        ]}
      />
      <TrackTable label={title} tracks={tracks} columns={COLUMNS} numbers="position" showArtwork />
    </Page>
  );
}
