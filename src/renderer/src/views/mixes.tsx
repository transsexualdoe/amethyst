import type { Mix } from '@shared/mixes/make-mixes';
import { Play, Sparkles } from 'lucide-react';
import { useLayoutEffect } from 'react';
import { useApp, useDevice, useListening, usePlayer, useUi } from '@/app/stores';
import { PlaylistCover } from '@/components/library/hero';
import { LibraryGate } from '@/components/library/library-gate';
import { Page, PageHeader } from '@/components/shell/page';
import { EmptyState } from '@/components/ui/feedback';
import { useMixes } from '@/hooks/use-mixes';

export function MixesView() {
  return (
    <LibraryGate>
      <Mixes />
    </LibraryGate>
  );
}

/** Playlists that Amethyst makes from what the listener plays. */
function Mixes() {
  const { player } = useApp();
  const refresh = useListening((state) => state.refresh);
  const mixes = useMixes();
  const device = useDevice() === 'PC' ? 'computer' : 'phone';

  // Before anything is drawn, so that no old mixes flash up.
  useLayoutEffect(() => refresh(player.getState().playCounts), [refresh, player]);

  return (
    <Page label="Your Mixes">
      <PageHeader title="Your Mixes" detail="Playlists made from what you listen to. They change as you do." />
      {mixes.length === 0 ? (
        <EmptyState icon={Sparkles} title="Your mixes will appear here">
          Play some of your own music files first. Amethyst learns what you like on this {device}, and nothing about it is sent anywhere.
        </EmptyState>
      ) : (
        <ul aria-label="Your Mixes" className="grid grid-cols-[repeat(auto-fill,minmax(184px,1fr))] gap-x-6 gap-y-8 px-7 pt-2">
          {mixes.map((mix) => (
            <li key={mix.id} className="min-w-0">
              <MixTile mix={mix} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}

function MixTile({ mix: { id, title, description, tracks } }: { mix: Mix }) {
  const navigate = useUi((state) => state.navigate);
  const playTracks = usePlayer((state) => state.playTracks);
  return (
    <article className="group/mix relative">
      <button type="button" aria-label={`${title}, ${description}`} onClick={() => navigate({ view: 'mix', id })} className="block w-full text-left">
        <span className="block transition duration-200 ease-soft group-hover/mix:brightness-90">
          <PlaylistCover tracks={tracks} />
        </span>
        <span className="mt-3 block truncate font-semibold">{title}</span>
        <span className="mt-0.5 line-clamp-2 text-sm text-dim">{description}</span>
      </button>
      {/* As tall as the square cover, so that the button sits in its corner. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex aspect-square items-end justify-end p-2.5">
        <button
          type="button"
          aria-label={`Play ${title}`}
          onClick={() => void playTracks(tracks, { shuffle: false })}
          className="pointer-events-auto flex size-10 items-center justify-center rounded-full bg-accent text-white shadow-[0_6px_18px_-4px_rgb(0_0_0/0.8)] transition hover:brightness-110 active:scale-90"
        >
          <Play size={17} fill="currentColor" aria-hidden className="translate-x-px" />
        </button>
      </div>
    </article>
  );
}
