import type { PhoneLibrary, PhoneTrack } from '@shared/phone';

export type Tab = 'Songs' | 'Albums' | 'Artists' | 'Playlists' | 'Mixes';
export interface Collection {
  id: string;
  name: string;
  artist?: string;
  /** Why these songs are in a mix. */
  description?: string;
  tracks: PhoneTrack[];
  leftOut?: number;
}

export function search(tracks: PhoneTrack[], text: string): PhoneTrack[] {
  const query = text.trim().toLowerCase();
  if (!query) return tracks;
  return tracks.filter(({ title, album, artist, albumArtist }) =>
    [title, album, artist, albumArtist].some(field => field?.toLowerCase().includes(query)));
}

export function collections({ tracks, playlists, mixes }: PhoneLibrary, tab: Tab): Collection[] {
  if (tab === 'Songs') return [];
  if (tab === 'Playlists' || tab === 'Mixes') {
    const byId = new Map(tracks.map(track => [track.id, track]));
    const lists = tab === 'Mixes' ? mixes : playlists;
    return lists.map(({ trackIds, ...list }) => ({ ...list, tracks: trackIds.flatMap(key => byId.get(key) ?? []) }));
  }
  const album = tab === 'Albums';
  const groups = new Map<string, Collection>();
  for (const track of tracks) {
    const name = album ? track.album || 'Unknown Album' : track.artist || 'Unknown Artist';
    const id = album ? track.albumId ?? JSON.stringify([name, track.albumArtist ?? track.artist]) : name;
    let group = groups.get(id);
    if (!group) {
      group = { id, name, tracks: [] };
      groups.set(id, group);
    }
    group.tracks.push(track);
  }
  if (album) {
    for (const group of groups.values()) {
      const artists = new Set(group.tracks.map(track => track.artist));
      group.artist = group.tracks.find(track => track.albumArtist)?.albumArtist
        ?? (artists.size === 1 ? group.tracks[0]!.artist : 'Various Artists');
      group.tracks.sort((a, b) => (a.discNumber ?? 1) - (b.discNumber ?? 1)
        || (a.trackNumber ?? 0) - (b.trackNumber ?? 0));
    }
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}
