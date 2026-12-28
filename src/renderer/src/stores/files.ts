import { create } from 'zustand';
import type { AmethystBridge } from '@shared/bridge';
import type { FilesReport, LibraryChoice, Lookup } from '@shared/files';
import type { Track } from '@shared/track';

export interface FilesState {
  folders: FilesReport['folders'];
  /** How far reading them has come; `null` when nothing is being read. */
  scan: FilesReport['scan'];
  /** How many songs still wait for their missing details. */
  lookingUp: number;
  /** The library exported from iTunes that gives songs their dates. */
  library: FilesReport['library'];

  /** Asks for a folder, and says whether one was chosen. */
  addFolder(): Promise<boolean>;
  addDefaultFolder(): Promise<boolean>;
  /** Forgets a folder. The files in it stay as they are. */
  removeFolder(path: string): Promise<void>;
  /** Looks for new, changed and deleted songs. */
  rescan(): Promise<void>;
  /** Looks for the missing details of a song once more, or takes wrong ones away. */
  lookUp(id: string, lookup: Lookup): Promise<void>;
  chooseLibrary(): Promise<LibraryChoice>;
  forgetLibrary(): Promise<void>;
}

interface FilesOptions {
  initial: FilesReport;
  bridge: Pick<
    AmethystBridge,
    | 'chooseMusicFolder'
    | 'addDefaultMusicFolder'
    | 'removeMusicFolder'
    | 'rescanMusic'
    | 'lookUpDetails'
    | 'chooseLibraryFile'
    | 'forgetLibraryFile'
    | 'onFilesChanged'
  >;
  onTracks: (tracks: readonly Track[]) => void;
}

export function createFilesStore({ initial, bridge, onTracks }: FilesOptions) {
  const store = create<FilesState>()(() => ({
    folders: initial.folders,
    scan: initial.scan,
    lookingUp: initial.lookingUp,
    library: initial.library,
    addFolder: () => bridge.chooseMusicFolder(),
    addDefaultFolder: () => bridge.addDefaultMusicFolder(),
    removeFolder: (path) => bridge.removeMusicFolder(path),
    rescan: () => bridge.rescanMusic(),
    lookUp: (id, lookup) => bridge.lookUpDetails(id, lookup),
    chooseLibrary: () => bridge.chooseLibraryFile(),
    forgetLibrary: () => bridge.forgetLibraryFile(),
  }));
  let songs = initial.tracks ?? [];
  onTracks(songs);
  bridge.onFilesChanged(({ folders, scan, lookingUp, library, tracks, changed }) => {
    // The songs first, so that no page says there are none in between.
    if (tracks || changed) {
      const latest = new Map(changed?.map((track) => [track.id, track]));
      songs = tracks ?? songs.map((song) => latest.get(song.id) ?? song);
      onTracks(songs);
    }
    store.setState({ folders, scan, lookingUp, library });
  });
  // Asked for from here, so that nothing is reported before the page listens.
  if (initial.folders.length > 0) void bridge.rescanMusic().catch(() => undefined);
  return store;
}
