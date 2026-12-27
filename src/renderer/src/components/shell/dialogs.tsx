import { useUi } from '@/app/stores';
import {
  CopyPlaylistDialog,
  DeletePlaylistDialog,
  NewPlaylistDialog,
  RenamePlaylistDialog,
} from '@/components/playlists/playlist-dialogs';
import { SettingsDialog } from '@/components/settings/settings-dialog';

export function Dialogs() {
  const dialog = useUi((state) => state.dialog);
  switch (dialog?.type) {
    case 'settings':
      return <SettingsDialog />;
    case 'new-playlist':
      return <NewPlaylistDialog tracks={dialog.tracks} />;
    case 'rename-playlist':
      return <RenamePlaylistDialog id={dialog.id} name={dialog.name} />;
    case 'delete-playlist':
      return <DeletePlaylistDialog id={dialog.id} name={dialog.name} />;
    case 'copy-playlist':
      return <CopyPlaylistDialog id={dialog.id} name={dialog.name} reason={dialog.reason} />;
    default:
      return null;
  }
}
