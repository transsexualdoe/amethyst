import type { LocalPlaylist } from '@shared/local-playlists';
import type { Mix } from '@shared/mixes/make-mixes';
import type { PhoneLibrary, PhoneTrack } from '@shared/phone';
import type { Track } from '@shared/track';

export function phoneLibrary(tracks: Track[], playlists: LocalPlaylist[], mixes: Mix[]): PhoneLibrary {
  const songs = new Map<string, PhoneTrack>();
  for (const track of tracks) {
    if (track.source !== 'file' || !/^file:[\w-]+$/.test(track.id)) continue;
    const id = track.id.slice('file:'.length);
    // Never spread a Track here. It can hold playback data and internal addresses.
    const { title, artist, album, albumArtist, libraryAlbumId, trackNumber, discNumber, durationMs, dateAdded } = track;
    songs.set(track.id, {
      id, title, artist, album, albumArtist, albumId: libraryAlbumId, trackNumber, discNumber, durationMs, dateAdded,
      cover: coverFor(id, track.artwork?.url),
    });
  }
  return {
    tracks: [...songs.values()],
    playlists: playlists.map(({ id, name, tracks }) => {
      // Playlists can keep old copies of songs. Use their positions, never their details.
      const trackIds: string[] = [];
      for (const track of tracks) {
        const song = track.source === 'file' && songs.get(track.id);
        if (song) trackIds.push(song.id);
      }
      return { id, name, trackIds, leftOut: tracks.length - trackIds.length };
    }),
    mixes: mixes.map(({ id, title, description, tracks }) => ({
      id, name: title, description, trackIds: tracks.flatMap((track) => songs.get(track.id)?.id ?? []),
    })),
  };
}

function coverFor(id: string, url?: string): string | undefined {
  if (!url) return;
  if (url.startsWith('https://') && !url.includes('\\')) return url;
  if (!url.startsWith('amethyst-files://cover/')) return;
  const version = new URL(url).searchParams.get('v');
  return '/cover/' + id + '?' + (version && /^-?\d+$/.test(version) ? 'v=' + version + '&' : '') + 'size={w}';
}
