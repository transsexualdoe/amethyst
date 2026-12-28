import { HardDrive, ListMusic, type LucideIcon } from 'lucide-react';
import { type FormEvent, type ReactNode, useState } from 'react';
import type { Track } from '@shared/track';
import { useActions, useApp, useDevice, useIsPhone, usePlaylists, useSession, useUi } from '@/app/stores';
import { Button } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';
import { formatCount } from '@/lib/format';
import { toMusicError } from '@/musickit/errors';
import type { PlaylistTarget } from '@/stores/playlists';

const FIELD =
  'h-9 w-full phone:h-12 rounded-lg border border-line-strong bg-black/30 px-3 transition outline-none placeholder:text-faint focus:border-accent focus:ring-3 focus:ring-accent/25';

type Place = PlaylistTarget['source'];

export function NewPlaylistDialog({ tracks }: { tracks: readonly Track[] }) {
  const actions = useActions();
  const close = useUi((state) => state.closeDialog);
  const isSignedIn = useSession((state) => state.isSignedIn);
  const isPhone = useIsPhone();
  const hasFiles = tracks.some((track) => track.source === 'file');
  const [name, setName] = useState('');
  const [place, setPlace] = useState<Place>('local');
  const [isBusy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await actions.createPlaylist({ name: name.trim(), place, tracks });
      close();
    } catch (error) {
      setProblem(toMusicError(error).message);
      setBusy(false);
    }
  };

  return (
    <Dialog title="New Playlist" onClose={close}>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <input
          data-autofocus
          type="text"
          aria-label="Name"
          placeholder="Name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />
        {!isPhone && <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-dim">Keep it</legend>
          <PlaceOption
            icon={HardDrive}
            title="On this PC"
            detail="You can rename, change and delete it here."
            isChosen={place === 'local'}
            onChoose={() => setPlace('local')}
          />
          <PlaceOption
            icon={ListMusic}
            title="In your Apple Music library"
            detail={
              hasFiles
                ? 'Apple Music cannot hold your own files.'
                : isSignedIn
                ? 'It appears on all your devices. Apple only lets other apps add songs to it, not change or remove them.'
                : 'Sign in to Apple Music to use this.'
            }
            isChosen={place === 'library'}
            isDisabled={!isSignedIn || hasFiles}
            onChoose={() => setPlace('library')}
          />
        </fieldset>}
        {tracks.length > 0 && <p className="text-sm text-dim">{formatCount(tracks.length, 'song')} will be added.</p>}
        {problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
        <Footer onCancel={close}>
          <Button type="submit" variant="primary" disabled={name.trim() === '' || isBusy}>
            {isBusy ? 'Creating…' : 'Create'}
          </Button>
        </Footer>
      </form>
    </Dialog>
  );
}

interface PlaceOptionProps {
  icon: LucideIcon;
  title: string;
  detail: string;
  isChosen: boolean;
  isDisabled?: boolean;
  onChoose: () => void;
}

function PlaceOption({ icon: Icon, title, detail, isChosen, isDisabled = false, onChoose }: PlaceOptionProps) {
  return (
    <label
      className={`flex gap-3 rounded-xl border p-3 transition has-focus-visible:ring-2 has-focus-visible:ring-accent ${
        isChosen ? 'border-accent bg-accent/12' : 'border-line hover:bg-fill'
      } ${isDisabled ? 'pointer-events-none opacity-45' : ''}`}
    >
      <input
        type="radio"
        name="place"
        checked={isChosen}
        disabled={isDisabled}
        onChange={onChoose}
        className="sr-only"
      />
      <Icon size={18} aria-hidden className="mt-0.5 shrink-0 text-accent-ink" />
      <span>
        <span className="block font-medium">{title}</span>
        <span className="block text-sm text-dim">{detail}</span>
      </span>
    </label>
  );
}

export function RenamePlaylistDialog({ id, name: oldName }: { id: string; name: string }) {
  const close = useUi((state) => state.closeDialog);
  const rename = usePlaylists((state) => state.rename);
  const [name, setName] = useState(oldName);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    rename(id, name.trim());
    close();
  };

  return (
    <Dialog title="Rename Playlist" onClose={close} className="w-96">
      <form onSubmit={submit} className="flex flex-col gap-4">
        <input
          data-autofocus
          type="text"
          aria-label="Name"
          maxLength={100}
          value={name}
          onFocus={(event) => event.target.select()}
          onChange={(event) => setName(event.target.value)}
          className={FIELD}
        />
        <Footer onCancel={close}>
          <Button type="submit" variant="primary" disabled={name.trim() === ''}>
            Rename
          </Button>
        </Footer>
      </form>
    </Dialog>
  );
}

export function DeletePlaylistDialog({ id, name }: { id: string; name: string }) {
  const device = useDevice();
  const { ui } = useApp();
  const close = useUi((state) => state.closeDialog);
  const remove = usePlaylists((state) => state.remove);

  const confirm = () => {
    const { route, navigate } = ui.getState();
    remove(id);
    close();
    if (route.view === 'playlist' && route.id === id) navigate({ view: device === 'phone' ? 'playlists' : 'songs' });
  };

  return (
    <Dialog title="Delete Playlist?" onClose={close} className="w-96">
      <p className="text-dim">
        “{name}” will be removed from this {device}. The songs themselves are kept.
      </p>
      <Footer onCancel={close}>
        <Button data-autofocus variant="danger" onClick={confirm}>
          Delete
        </Button>
      </Footer>
    </Dialog>
  );
}

const LIMITS = {
  rename: 'rename a playlist',
  delete: 'delete a playlist',
  'remove-songs': 'remove songs from a playlist',
};

/** For the changes Apple keeps to itself. An honest way out is better than a failing button. */
export function CopyPlaylistDialog({ id, name, reason }: { id: string; name: string; reason: keyof typeof LIMITS }) {
  const actions = useActions();
  const close = useUi((state) => state.closeDialog);

  const copy = () => {
    close();
    void actions.copyPlaylist({ id, name });
  };

  return (
    <Dialog title="This has to be done in Apple Music" onClose={close}>
      <p className="text-dim">
        “{name}” is in your Apple Music library, and Apple does not let other apps {LIMITS[reason]} there. You can do it
        in Apple’s own app, or make a copy on this PC that you can change here.
      </p>
      <Footer onCancel={close}>
        <Button onClick={() => actions.openExternal(`https://music.apple.com/library/playlist/${encodeURIComponent(id)}`)}>
          Open in Apple Music
        </Button>
        <Button data-autofocus variant="primary" onClick={copy}>
          Make a Copy
        </Button>
      </Footer>
    </Dialog>
  );
}

function Footer({ onCancel, children }: { onCancel: () => void; children: ReactNode }) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      <Button onClick={onCancel}>Cancel</Button>
      {children}
    </div>
  );
}
