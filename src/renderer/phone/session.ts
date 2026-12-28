import { artworkUrl } from '@/musickit/mappers';
import type { PhonePlayer } from './player';

/** Some phone browsers only expose part of Media Session over home Wi-Fi. */
export function publishPlayback(player: PhonePlayer, session: MediaSession) {
  const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
    play: () => { if (!player.state.getState().playing) player.toggle(); },
    pause: () => { if (player.state.getState().playing) player.toggle(); },
    stop: () => player.clear(),
    nexttrack: () => player.next(),
    previoustrack: () => player.previous(),
    seekto: ({ seekTime }) => { if (seekTime !== undefined) player.seek(seekTime); },
    seekbackward: ({ seekOffset }) => player.seek(player.state.getState().position - (seekOffset ?? 10)),
    seekforward: ({ seekOffset }) => player.seek(player.state.getState().position + (seekOffset ?? 10)),
  };
  for (const [action, handler] of Object.entries(handlers)) {
    try {
      session.setActionHandler(action as MediaSessionAction, handler);
    } catch { /* Older phones may not support this button. */ }
  }

  player.state.subscribe(({ track, position, duration, playing }, previous) => {
    try {
      if (track !== previous.track && typeof MediaMetadata !== 'undefined') {
        if (track) {
          const { title, artist, album, cover } = track;
          const src = cover && artworkUrl({ url: cover }, 640);
          session.metadata = new MediaMetadata({ title, artist, album, artwork: src ? [{ src }] : [] });
        } else {
          session.metadata = null;
        }
      }
      if (track !== previous.track || playing !== previous.playing) {
        session.playbackState = !track ? 'none' : playing ? 'playing' : 'paused';
      }
      if (duration > 0) session.setPositionState?.({ duration, position: Math.min(position, duration), playbackRate: 1 });
      else session.setPositionState?.();
    } catch { /* Missing lock-screen controls should never interrupt a song. */ }
  });
}
