import { useMemo } from 'react';
import type { Track } from '@shared/track';
import { ListBox } from '@/components/ui/list-box';
import { formatCount } from '@/lib/format';
import { browseColumns, type ColumnSelection, type ColumnValue, narrowSelection } from '@/lib/library-filter';

interface ColumnBrowserProps {
  tracks: readonly Track[];
  selection: ColumnSelection;
  onSelect: (selection: ColumnSelection) => void;
}

/** The three linked lists above the songs: choosing in one narrows those to its right. */
export function ColumnBrowser({ tracks, selection, onSelect }: ColumnBrowserProps) {
  const columns = useMemo(() => browseColumns(tracks, selection), [tracks, selection]);
  const choose = (change: Partial<ColumnSelection>) => onSelect(narrowSelection(tracks, { ...selection, ...change }));

  return (
    <div className="grid h-52 shrink-0 [@media(max-height:620px)]:h-32 grid-cols-3 grid-rows-1 border-t border-line bg-black/20">
      <Column noun="Genre" values={columns.genres} chosen={selection.genre} onChoose={(genre) => choose({ genre })} />
      <Column noun="Artist" values={columns.artists} chosen={selection.artist} onChoose={(artist) => choose({ artist })} />
      <Column noun="Album" values={columns.albums} chosen={selection.album} onChoose={(album) => choose({ album })} />
    </div>
  );
}

interface ColumnProps {
  noun: string;
  values: ColumnValue[];
  chosen: string | null;
  onChoose: (value: string | null) => void;
}

interface Choice {
  /** `null` stands for “All”. */
  value: string | null;
  count?: number;
}

function Column({ noun, values, chosen, onChoose }: ColumnProps) {
  const choices = useMemo<Choice[]>(() => [{ value: null }, ...values], [values]);
  return (
    <section className="flex min-w-0 flex-col border-line not-first:border-l">
      <h2 className="flex h-6 shrink-0 items-center border-b border-line px-3 text-xs font-medium text-dim">{noun}</h2>
      <ListBox
        label={noun}
        items={choices}
        chosenIndex={choices.findIndex(({ value }) => value === chosen)}
        onChoose={({ value }) => onChoose(value)}
        rowHeight={24}
        keyOf={({ value }) => value ?? ''}
        rowClassName={(isChosen) =>
          `justify-between gap-3 px-3 ${
            isChosen ? 'bg-white/14 group-focus-within/list:bg-accent/55' : 'hover:bg-white/[0.06]'
          }`
        }
      >
        {({ value, count }) => (
          <>
            <span className="truncate">{value ?? `All (${formatCount(values.length, noun)})`}</span>
            {count !== undefined && <span className="text-xs text-faint tabular-nums">{count}</span>}
          </>
        )}
      </ListBox>
    </section>
  );
}
