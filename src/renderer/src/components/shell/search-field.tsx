import { Search, X } from 'lucide-react';
import { SEARCH_FIELD_ID } from '@/app/shortcuts';
import { useUi } from '@/app/stores';

export function SearchField() {
  const term = useUi((state) => state.searchTerm);
  const setTerm = useUi((state) => state.setSearchTerm);
  const navigate = useUi((state) => state.navigate);

  return (
    <div className="relative mx-2.5 mb-2 phone:mx-4 phone:mt-3">
      <Search size={14} aria-hidden className="absolute top-1/2 left-2.5 -translate-y-1/2 text-faint phone:left-3.5 phone:size-4.5" />
      <input
        id={SEARCH_FIELD_ID}
        type="text"
        role="searchbox"
        aria-label="Search"
        placeholder="Search"
        spellCheck={false}
        enterKeyHint="search"
        value={term}
        onFocus={() => navigate({ view: 'search' })}
        onChange={(event) => {
          setTerm(event.target.value);
          navigate({ view: 'search' });
        }}
        onKeyDown={(event) => event.key === 'Escape' && (term ? setTerm('') : event.currentTarget.blur())}
        className="h-7.5 w-full rounded-lg border border-line bg-black/25 pr-7 pl-8 transition outline-none placeholder:text-faint focus:border-accent focus:ring-3 focus:ring-accent/25 phone:h-12 phone:rounded-xl phone:pr-12 phone:pl-10.5"
      />
      {term && (
        <button
          type="button"
          aria-label="Clear the search"
          onClick={() => setTerm('')}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full p-1 text-dim hover:text-ink phone:right-0.5 phone:p-3.5"
        >
          <X size={12} aria-hidden className="phone:size-4" />
        </button>
      )}
    </div>
  );
}
