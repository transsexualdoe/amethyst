import { FolderPlus, Globe, LibraryBig, LogIn } from 'lucide-react';
import type { ReactNode } from 'react';
import { useActions, useDevice, useFiles, useHasWebPlayer, useLibrary, useSession, useSettings, useUi } from '@/app/stores';
import { ConnectionProblem } from '@/components/shell/connection-problem';
import { Button } from '@/components/ui/buttons';
import { Centered } from '@/components/ui/centered';
import { EmptyState, Problem, Spinner } from '@/components/ui/feedback';
import { formatCount } from '@/lib/format';

/** Shows a library page once there is a library, and otherwise says what is missing. */
export function LibraryGate({ children }: { children: ReactNode }) {
  const isSignedIn = useSession((state) => state.isSignedIn);
  const isConnecting = useSession((state) => state.phase === 'starting' || state.phase === 'connecting');
  const hasFailed = useSession((state) => state.phase === 'failed');
  const isReadingFiles = useFiles((state) => state.scan !== null && state.folders.length > 0);
  const hasFolders = useFiles((state) => state.folders.length > 0);
  const status = useLibrary((state) => state.status);
  const isEmpty = useLibrary((state) => state.songs.length + state.albums.length === 0);
  const progress = useLibrary((state) => state.progress);
  const error = useLibrary((state) => state.error);
  const refresh = useLibrary((state) => state.refresh);
  const device = useDevice();

  if (!isEmpty) return children;
  if (isConnecting || isReadingFiles) {
    return (
      <Centered>
        <div className="m-auto flex animate-[fade_200ms_300ms_backwards] flex-col items-center gap-3 text-dim">
          <Spinner label={isReadingFiles ? 'Reading your files' : 'Connecting to Apple Music'} />
          {isReadingFiles ? 'Reading your files…' : 'Connecting to Apple Music…'}
        </div>
      </Centered>
    );
  }
  if (hasFailed && !hasFolders) return <ConnectionProblem />;
  if (!isSignedIn) return hasFolders ? <NoSongs /> : <EmptyLibrary />;
  if (status === 'failed' && error) return <Centered><Problem error={error} onRetry={() => void refresh()} /></Centered>;
  if (status !== 'ready') {
    return (
      <Centered>
        <div className="m-auto flex animate-[fade_200ms_300ms_backwards] flex-col items-center gap-3 text-dim">
          <Spinner label="Loading your library" />
          {progress?.total ? `Loading ${formatCount(progress.total, 'song')}…` : 'Loading your library…'}
        </div>
      </Centered>
    );
  }
  return (
    <Centered>
      <EmptyState icon={LibraryBig} title="Your library is empty">
        {device === 'phone' ? 'Hold' : 'Right-click'} a song or an album and choose “Add to Library”.
      </EmptyState>
    </Centered>
  );
}

function EmptyLibrary() {
  const device = useDevice();
  const actions = useActions();
  const hasToken = useSettings((state) => state.developerToken !== null);
  const hasWebPlayer = useHasWebPlayer();
  const isSigningIn = useSession((state) => state.isSigningIn);
  const navigate = useUi((state) => state.navigate);
  return (
    <Centered>
      <EmptyState
        icon={LibraryBig}
        title="Your library lives here"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={FolderPlus} onClick={() => void actions.addDefaultMusicFolder()}>
              Use my Music folder
            </Button>
            <Button onClick={() => void actions.addMusicFolder()}>Choose another folder…</Button>
            {hasToken ? (
              <Button icon={LogIn} disabled={isSigningIn} onClick={() => void actions.signIn()}>
                {isSigningIn ? 'Signing In…' : 'Sign In'}
              </Button>
            ) : (
              hasWebPlayer && (
                <Button icon={Globe} onClick={() => navigate({ view: 'web' })}>
                  Open Apple Music
                </Button>
              )
            )}
          </div>
        }
      >
        {hasToken
          ? `Add music files from this ${device}, or sign in to see your Apple Music library.`
          : `Add music files from this ${device}.${hasWebPlayer ? ' Your Apple Music library is under Apple Music.' : ''}`}
      </EmptyState>
    </Centered>
  );
}

function NoSongs() {
  const actions = useActions();
  const openDialog = useUi((state) => state.openDialog);
  return (
    <Centered>
      <EmptyState
        icon={LibraryBig}
        title="No songs found"
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" icon={FolderPlus} onClick={() => void actions.addMusicFolder()}>
              Choose another folder…
            </Button>
            <Button onClick={() => openDialog({ type: 'settings' })}>Settings</Button>
          </div>
        }
      >
        Your folders hold no music files that Amethyst can play.
      </EmptyState>
    </Centered>
  );
}

