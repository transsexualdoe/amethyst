import { FolderPlus, Globe, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useActions, useDevice, useHasWebPlayer, useUi } from '@/app/stores';
import { Gem } from '@/components/shell/gem';
import { Button } from '@/components/ui/buttons';

/** The first page, while Amethyst does not know yet where the music comes from. */
export function WelcomeView() {
  const actions = useActions();
  const navigate = useUi((state) => state.navigate);
  const hasWebPlayer = useHasWebPlayer();
  const device = useDevice();
  return (
    <div className="flex h-full overflow-y-auto">
      <div className="m-auto w-full max-w-2xl animate-rise px-7 py-8 phone:px-5">
        <Gem className="mx-auto size-16 drop-shadow-[0_8px_30px_rgb(168_85_247/0.55)]" />
        <h1 className="mt-5 text-center text-2xl font-bold tracking-tight">Where is your music?</h1>
        {device === 'PC' && (
          <p className="mt-2 text-center text-dim">
            {hasWebPlayer
              ? 'You can use both, and change your mind at any time.'
              : 'Apple Music is turned off. You can turn it on in Settings.'}
          </p>
        )}
        <div className={`mt-7 grid gap-4 ${hasWebPlayer ? 'md:grid-cols-2' : ''}`}>
          {hasWebPlayer && (
            <Choice
              icon={Globe}
              title="Apple Music"
              action={
                <Button variant="primary" onClick={() => navigate({ view: 'web' })}>
                  Open Apple Music
                </Button>
              }
            >
              Listen with your Apple Music subscription. You sign in on Apple’s own page.
            </Choice>
          )}
          <Choice
            icon={FolderPlus}
            title={device === 'PC' ? 'Music on this computer' : 'Music on this phone'}
            action={
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => void actions.addDefaultMusicFolder()}>
                  Use my Music folder
                </Button>
                <Button onClick={() => void actions.addMusicFolder()}>Choose another folder…</Button>
              </div>
            }
          >
            Play the music files you already have. Amethyst never moves or changes them. It looks up missing artists and
            covers online, which you can turn off in Settings.
          </Choice>
        </div>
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
