import type { Track } from '@shared/track';
import { artworkUrl } from '@/musickit/mappers';
import type { PlaybackEngine, MusicPlayer } from '@/player/music-player';

const COVER_SIZE = 640;

interface MediaSessionOptions {
  /** Plays the files. */
  files: PlaybackEngine;
  /** Does what the keys ask for. */
  player: MusicPlayer;
}

/**
 * Shows files on the media controls of Windows, and lets those and the media
 * keys control them. Apple's players do this for their own songs.
 */
export function showFilesOnMediaControls({ files, player }: MediaSessionOptions): void {
  const { mediaSession } = navigator;
  const handlers: Partial<Record<MediaSessionAction, (details: MediaSessionActionDetails) => void>> = {
    play: () => void (player.snapshot.status === 'paused' && player.toggle()),
    pause: () => void player.pause(),
    stop: () => void player.stop(),
    nexttrack: () => void player.next().catch(() => undefined),
    previoustrack: () => void player.previous().catch(() => undefined),
    seekto: ({ seekTime }) => void (seekTime !== undefined && player.seek(seekTime)),
  };
  let shown: { key: string; track: Track; metadata: MediaMetadata; cover: string | null } | null = null;

  const clear = () => {
    // Another player may already show its own song there.
    if (shown && mediaSession.metadata === shown.metadata) mediaSession.metadata = null;
    if (shown?.cover) URL.revokeObjectURL(shown.cover);
    shown = null;
  };

  files.subscribe(({ current }) => {
    if (current?.key === shown?.key && current?.track === shown?.track) return;
    clear();
    if (!current) return;
    const { title, artist, album, artwork } = current.track;
    const metadata = new MediaMetadata({ title, artist, album });
    const showing = { key: current.key, track: current.track, metadata, cover: null as string | null };
    shown = showing;
    mediaSession.metadata = metadata;
    for (const [action, handler] of Object.entries(handlers)) {
      mediaSession.setActionHandler(action as MediaSessionAction, handler);
    }

    // Windows cannot ask the app for a picture by its own address, so it gets a copy.
    const url = artworkUrl(artwork, COVER_SIZE);
    if (!url) return;
    void fetch(url)
      .then((response) => (response.ok ? response.blob() : null))
      .then((picture) => {
        if (!picture || shown !== showing) return;
        showing.cover = URL.createObjectURL(picture);
        metadata.artwork = [{ src: showing.cover, type: picture.type }];
      })
      .catch(() => undefined);
  });
}
