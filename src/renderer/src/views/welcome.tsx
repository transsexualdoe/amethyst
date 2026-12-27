import { FolderPlus, Globe, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useActions, useHasWebPlayer, useUi } from '@/app/stores';
import { Gem } from '@/components/shell/gem';
import { Button } from '@/components/ui/buttons';

/** The first page, while Amethyst does not know yet where the music comes from. */
export function WelcomeView() {
  const actions = useActions();
  const navigate = useUi((state) => state.navigate);
  const hasWebPlayer = useHasWebPlayer();
  return (
    <div className="flex h-full overflow-y-auto">
      <div className="m-auto w-full max-w-2xl animate-rise px-7 py-8">
        <Gem className="mx-auto size-16 drop-shadow-[0_8px_30px_rgb(168_85_247/0.55)]" />
        <h1 className="mt-5 text-center text-2xl font-bold tracking-tight">Where is your music?</h1>
        <p className="mt-2 text-center text-dim">{hasWebPlayer
            ? 'You can use both, and change your mind at any time.'
            : 'Apple’s web player is off. You can turn it on in Settings.'}</p>
        <div className={`mt-7 grid gap-4 ${hasWebPlayer ? 'lg:grid-cols-2' : ''}`}>
          {hasWebPlayer && <Choice icon={Globe} title="On Apple Music" action={<Button variant="primary" onClick={() => navigate({ view: 'web' })}>Open Apple Music</Button>}>
            Opens Apple’s own web player inside Amethyst. Sign in there with your subscription, or listen to previews without
            one.
          </Choice>}
          <Choice icon={FolderPlus} title="On this PC" action={<Button variant="primary" onClick={() => void actions.addMusicFolder()}>Add a Folder…</Button>}>
            Plays your own music files, with albums, playlists and Up Next. The files are never moved or changed. Missing
            artists, albums and covers are looked up at Apple, which you can turn off in Settings.
          </Choice>
        </div>
        <p className="mt-6 text-center text-sm text-faint">
          Do you have an Apple developer token?{' '}
          <button
            type="button"
            onClick={() => navigate({ view: 'listen-now' })}
            className="rounded text-accent-ink hover:underline"
          >
            Connect with it
          </button>
        </p>
      </div>
    </div>
  );
}

function Choice({ icon: Icon, title, action, children }: { icon: LucideIcon; title: string; action: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col items-start gap-3 rounded-2xl border border-line bg-white/[0.04] p-5">
      <Icon size={26} strokeWidth={1.5} aria-hidden className="text-accent-ink" />
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="flex-1 text-dim">{children}</p>
      {action}
    </section>
  );
}
