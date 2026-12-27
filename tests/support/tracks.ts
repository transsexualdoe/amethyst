import type { Track } from '../../src/shared/track';

/** A song for tests; only what matters to the test needs spelling out. */
export function track(title: string, overrides: Partial<Track> = {}): Track {
  const id = overrides.id ?? `id-${title}`;
  return {
    id,
    source: 'library',
    title,
    artist: 'Artist',
    album: 'Album',
    durationMs: 200_000,
    explicit: false,
    playParams: { id, kind: 'song' },
    ...overrides,
  };
}

export const titles = (tracks: readonly Track[]): string => tracks.map(({ title }) => title).join(' ');
