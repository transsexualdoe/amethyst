interface ChipsProps {
  label: string;
  options: readonly { id: string; name: string }[];
  chosen: string | undefined;
  /** The first chip, for no choice. */
  allLabel?: string;
  onChoose: (id: string | undefined) => void;
}

/** A row of small buttons to choose one of, such as genres. */
export function Chips({ label, options, chosen, allLabel, onChoose }: ChipsProps) {
  const chip = (id: string | undefined, name: string) => (
    <button
      key={id ?? ''}
      type="button"
      aria-pressed={chosen === id}
      onClick={() => onChoose(id)}
      className={`h-7 shrink-0 rounded-full px-3 text-sm font-medium transition active:scale-95 ${
        chosen === id ? 'bg-accent text-white' : 'bg-fill text-dim hover:bg-fill-strong hover:text-ink'
      }`}
    >
      {name}
    </button>
  );
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5 px-7 pb-4">
      {allLabel && chip(undefined, allLabel)}
      {options.map(({ id, name }) => chip(id, name))}
    </div>
  );
}
