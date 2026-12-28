import type { Unsubscribe } from '@shared/bridge';
import { artworkUrl } from '@/musickit/mappers';
import type { MusicPlayer, PlaybackEngine } from '@/player/music-player';
import type { Host } from './host';

const COVER_SIZE = 640;

/**
 * Shows the song on the lock screen. Its play button works by itself, as
 * Android plays the files, but only the page knows which song is next.
 */
export function showOnLockScreen(host: Host, { files, player }: { files: PlaybackEngine; player: MusicPlayer }): Unsubscribe {
  let shown: { key: string; track: unknown } | null = null;
  const stopWatching = files.subscribe(({ current }) => {
    if (!current || (current.key === shown?.key && current.track === shown.track)) return;
    const { key, track } = current;
    shown = { key, track };
    const { title, artist, album, artwork } = track;
    host.send('player.describe', { title, artist, album, cover: artworkUrl(artwork, COVER_SIZE) ?? '' });
  });
  const stopListening = host.on<'next' | 'previous'>('player.skip', (direction) => {
    void player[direction]().catch(() => undefined);
  });
  return () => {
    stopWatching();
    stopListening();
  };
}
