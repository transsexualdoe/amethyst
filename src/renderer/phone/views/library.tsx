import { useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Disc3, ListMusic, Mic2, Music2, Play, RefreshCw, Search, Shuffle, Sparkles } from 'lucide-react';
import type { PhoneLibrary, PhoneTrack } from '@shared/phone';
import { Gem } from '@/components/shell/gem';
import { formatCount } from '@/lib/format';
import { collections, search, type Collection, type Tab } from '../library';
import { player, refresh, useConnection } from '../store';
import { Cover, Rows, Songs } from './songs';

const tabs = { Songs: Music2, Albums: Disc3, Artists: Mic2, Playlists: ListMusic, Mixes: Sparkles };

export function Library({ library, player: mini }: { library: PhoneLibrary; player: ReactNode }) {
  const [tab, setTab] = useState<Tab>('Songs');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string>();
  const busy = useConnection(state => state.busy);
  const groups = useMemo(() => collections(library, tab), [library, tab]);
  const group = groups.find(item => item.id === selected);
  const visible = groups.filter(item =>
    [item.name, item.artist].some(field => field?.toLowerCase().includes(query.trim().toLowerCase())));
  const songs = useMemo(() => group?.tracks ?? search(library.tracks, query), [group, library, query]);
  const showSongs = tab === 'Songs' || !!group;
  const count = showSongs ? songs.length : visible.length;

  return (
    <>
      <header>
        {group ? (
          <button type="button" className="back" aria-label={'Back to ' + tab} onClick={() => setSelected(undefined)}>
            <ChevronLeft size={22} /> {tab}
          </button>
        ) : (
          <>
            <span className="brand"><Gem className="size-6" /> Amethyst</span>
            <button type="button" className="icon" aria-label="Refresh library" disabled={busy} onClick={() => void refresh()}>
              <RefreshCw size={18} className={busy ? 'animate-spin' : ''} />
            </button>
          </>
        )}
      </header>
      {group ? (
        <div className="detail">
          <Cover cover={art(group)} size={126} round={tab === 'Artists'} />
          <div>
            <h1>{group.name}</h1>
            {group.artist && <p>{group.artist}</p>}
            {group.description && <p>{group.description}</p>}
            <small>{formatCount(group.tracks.length, 'song')}</small>
            {!!group.leftOut && <small className="omitted">{formatCount(group.leftOut, 'song')} left out</small>}
          </div>
        </div>
      ) : (
        <>
          <div className="heading">
            <h1>{tab}</h1>
            <span>{tab === 'Mixes' ? 'Made from what you play' : formatCount(count, tab.slice(0, -1).toLowerCase())}</span>
          </div>
          <label className="search">
            <Search size={18} aria-hidden />
            <input
              type="search" aria-label="Search" value={query} autoComplete="off"
              placeholder={tab === 'Songs' ? 'Search songs, artists, albums' : 'Search ' + tab.toLowerCase()}
              onChange={event => setQuery(event.target.value)}
            />
          </label>
        </>
      )}
      {showSongs && !!count && <PlayButtons tracks={songs} />}
      {!count ? (
        <div className="empty">
          <Music2 size={30} />
          <p>{!group && query ? 'No matches' : group ? 'No music files in this collection' : 'No ' + tab.toLowerCase() + ' yet'}</p>
          {!query && <small>{group?.leftOut ? 'Only music files on your PC can play here.' : tab === 'Mixes' ? 'Play some music, then refresh here.' : 'Add music on your PC, then refresh here.'}</small>}
        </div>
      ) : showSongs ? (
        <Songs key={JSON.stringify([tab, selected, query])} tracks={songs} />
      ) : (
        <Groups key={JSON.stringify([tab, query])} groups={visible} tab={tab} open={setSelected} />
      )}
      {mini}
      <nav aria-label="Music library">
        {(Object.keys(tabs) as Tab[]).map(name => {
          const Icon = tabs[name];
          return (
            <button type="button" key={name} aria-current={name === tab ? 'page' : undefined}
              onClick={() => { setTab(name); setSelected(undefined); setQuery(''); }}>
              <Icon size={22} aria-hidden /> {name}
            </button>
          );
        })}
      </nav>
    </>
  );
}

function art(group: Collection) {
  return group.tracks.find(song => song.cover)?.cover;
}

interface GroupsProps {
  groups: Collection[];
  tab: Tab;
  open: (id: string) => void;
}

function Groups({ groups, tab, open }: GroupsProps) {
  if (tab === 'Albums') {
    return (
      <div className="scroll albums">
        {groups.map(group => (
          <button key={group.id} type="button" aria-label={group.name} onClick={() => open(group.id)}>
            <Cover cover={art(group)} size={190} />
            <span className="copy"><span>{group.name}</span><small>{group.artist}</small></span>
          </button>
        ))}
      </div>
    );
  }
  return (
    <Rows count={groups.length} row={index => {
      const group = groups[index]!;
      return (
        <button type="button" className="item" aria-label={group.name} onClick={() => open(group.id)}>
          <Cover cover={art(group)} round={tab === 'Artists'} />
          <span className="copy">
            <span>{group.name}</span><small>{group.description ?? formatCount(group.tracks.length, 'song')}</small>
          </span>
          <ChevronRight className="text-dim" size={18} />
        </button>
      );
    }} />
  );
}

function PlayButtons({ tracks }: { tracks: PhoneTrack[] }) {
  return (
    <div className="actions">
      <button type="button" className="primary" onClick={() => { player.shuffle = false; player.play(tracks, 0); }}>
        <Play fill="currentColor" size={16} aria-hidden /> Play all
      </button>
      <button type="button" onClick={() => { player.shuffle = true; player.play(tracks, Math.floor(Math.random() * tracks.length)); }}>
        <Shuffle size={17} aria-hidden /> Shuffle
      </button>
    </div>
  );
}
