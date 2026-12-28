import { Check, Folder } from 'lucide-react';
import { useId, useState } from 'react';
import { create, useStore } from 'zustand';
import { Button } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';
import { formatCount } from '@/lib/format';

/** A folder in which Android found music. */
export interface FolderOnPhone {
  path: string;
  name: string;
  songs: number;
}

interface Question {
  folders: FolderOnPhone[] | null;
  answer: (paths: string[]) => void;
}

const question = create<{ open: Question | null }>()(() => ({ open: null }));

/** Shows the folders with music, and gives the chosen ones. */
export function pickFolders(folders: FolderOnPhone[] | null): Promise<string[]> {
  question.getState().open?.answer([]);
  return new Promise((resolve) => {
    question.setState({
      open: {
        folders,
        answer: (paths) => {
          question.setState({ open: null });
          resolve(paths);
        },
      },
    });
  });
}

export function FolderPicker({ onOpenPermissions }: { onOpenPermissions: () => void }) {
  const open = useStore(question, (state) => state.open);
  if (!open) return null;
  const { folders, answer } = open;
  const close = () => answer([]);
  if (!folders) {
    return (
      <Dialog title="Amethyst cannot see your music" onClose={close}>
        <p className="text-dim">
          Android only shows your songs to apps you allow. In the settings of Amethyst, open Permissions and allow “Music
          and audio”. Then add your music again.
        </p>
        <Buttons onCancel={close}>
          <Button
            variant="primary"
            onClick={() => {
              onOpenPermissions();
              close();
            }}
          >
            Open Settings
          </Button>
        </Buttons>
      </Dialog>
    );
  }
  if (folders.length === 0) {
    return (
      <Dialog title="No other music found" onClose={close}>
        <p className="text-dim">
          Copy songs to the Music folder of this phone, for example from a PC with a cable. If they were only just copied,
          Android may need a moment to notice them.
        </p>
        <Buttons>
          <Button variant="primary" onClick={close}>
            OK
          </Button>
        </Buttons>
      </Dialog>
    );
  }
  return <FolderList folders={folders} onAnswer={answer} />;
}

function FolderList({ folders, onAnswer }: { folders: FolderOnPhone[]; onAnswer: (paths: string[]) => void }) {
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const chosen = folders.filter(({ path }) => !left.has(path));
  const turn = (path: string) => {
    const next = new Set(left);
    if (!next.delete(path)) next.add(path);
    setLeft(next);
  };
  return (
    <Dialog title="Which folders have your music?" onClose={() => onAnswer([])}>
      <ul className="-mx-2">
        {folders.map((folder) => (
          <FolderRow key={folder.path} folder={folder} isChosen={!left.has(folder.path)} onTurn={() => turn(folder.path)} />
        ))}
      </ul>
      <Buttons onCancel={() => onAnswer([])}>
        <Button variant="primary" disabled={chosen.length === 0} onClick={() => onAnswer(chosen.map(({ path }) => path))}>
          Add
        </Button>
      </Buttons>
    </Dialog>
  );
}

function FolderRow({ folder: { name, songs }, isChosen, onTurn }: { folder: FolderOnPhone; isChosen: boolean; onTurn: () => void }) {
  const id = useId();
  return (
    <li>
      <button
        type="button"
        role="checkbox"
        aria-checked={isChosen}
        aria-labelledby={id}
        onClick={onTurn}
        className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-fill"
      >
        <Folder size={22} strokeWidth={1.6} aria-hidden className="shrink-0 text-accent-ink" />
        <span id={id} className="min-w-0 flex-1">
          <span className="block truncate font-medium">{name}</span>
          <span className="block text-sm text-dim">{formatCount(songs, 'song')}</span>
        </span>
        <span
          className={`flex size-6 shrink-0 items-center justify-center rounded-md border transition ${
            isChosen ? 'border-accent bg-accent text-white' : 'border-line-strong'
          }`}
        >
          {isChosen && <Check size={16} strokeWidth={3} aria-hidden />}
        </span>
      </button>
    </li>
  );
}

function Buttons({ onCancel, children }: { onCancel?: () => void; children: React.ReactNode }) {
  return (
    <div className="mt-5 flex justify-end gap-2">
      {onCancel && <Button onClick={onCancel}>Cancel</Button>}
      {children}
    </div>
  );
}
