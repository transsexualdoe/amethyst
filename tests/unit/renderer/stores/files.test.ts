import { expect, test, vi } from 'vitest';
import type { FilesReport } from '@shared/files';
import type { Track } from '@shared/track';
import { createFilesStore } from '@/stores/files';
import { track } from '../../../support/tracks';

test('puts found details into the list of songs', () => {
  const songs = [track('One', { source: 'file' }), track('Two', { source: 'file' })];
  let report!: (report: FilesReport) => void;
  const shown: (readonly Track[])[] = [];
  const store = createFilesStore({
    initial: { folders: [], scan: null, lookingUp: 2, library: null, tracks: songs },
    bridge: {
      chooseMusicFolder: vi.fn(),
      addDefaultMusicFolder: vi.fn(),
      removeMusicFolder: vi.fn(),
      rescanMusic: vi.fn(),
      lookUpDetails: vi.fn(),
      chooseLibraryFile: vi.fn(),
      forgetLibraryFile: vi.fn(),
      onFilesChanged: (listener) => {
        report = listener;
        return () => undefined;
      },
    },
    onTracks: (tracks) => shown.push(tracks),
  });
  expect(store.getState().lookingUp).toBe(2);
  report({ folders: [], scan: null, lookingUp: 1, library: null, changed: [{ ...songs[1]!, artist: 'Found' }] });
  expect(store.getState().lookingUp).toBe(1);
  expect(shown.at(-1)!.map(({ title, artist }) => `${title} ${artist}`)).toEqual(['One Artist', 'Two Found']);
  report({ folders: [], scan: null, lookingUp: 0, library: null });
  expect(shown).toHaveLength(2);
});
