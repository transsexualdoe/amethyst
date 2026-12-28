import { makeMixes, type Mix } from '@shared/mixes/make-mixes';
import { useMemo } from 'react';
import { useLibrary, useListening } from '@/app/stores';

/** The mixes for the listener, made from their library and habits. */
export function useMixes(): Mix[] {
  const songs = useLibrary((state) => state.songs);
  const basis = useListening((state) => state.basis);
  return useMemo(() => makeMixes(songs, basis), [songs, basis]);
}
