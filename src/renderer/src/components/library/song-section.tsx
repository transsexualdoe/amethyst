import { useState } from 'react';
import type { Track } from '@shared/track';
import { Button } from '@/components/ui/buttons';
import type { SortColumn } from '@/lib/sort';
import { TrackTable } from './track-table';

interface SongSectionProps {
  title: string;
  tracks: readonly Track[];
  columns: readonly SortColumn[];
  /** How many songs to show until “Show All” is clicked. */
  shownAtFirst: number;
  isNumbered?: boolean;
}

/** A heading with the first few songs of a list under it. */
export function SongSection({ title, tracks, columns, shownAtFirst, isNumbered = false }: SongSectionProps) {
  const [showsAll, setShowsAll] = useState(false);
  return (
    <section aria-label={title} className="pb-6">
      <div className="flex h-9 items-center justify-between px-7 pb-1 phone:h-12 phone:pr-1 phone:pl-4">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {tracks.length > shownAtFirst && (
          <Button variant="plain" onClick={() => setShowsAll(!showsAll)}>
            {showsAll ? 'Show Fewer' : `Show All ${tracks.length}`}
          </Button>
        )}
      </div>
      <TrackTable
        label={title}
        tracks={tracks}
        columns={columns}
        showArtwork
        {...(isNumbered && { numbers: 'position' })}
        {...(!showsAll && { limit: shownAtFirst })}
      />
    </section>
  );
}
