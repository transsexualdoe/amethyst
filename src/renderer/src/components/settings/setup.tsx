import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useActions, useSession } from '@/app/stores';
import { Gem } from '@/components/shell/gem';
import { TokenForm } from './token-form';

const APPLE_KEYS = 'https://developer.apple.com/account/resources/authkeys/list';

/** Stands in for the pages that need a developer token until there is one Apple accepts. */
export function Setup() {
  const actions = useActions();
  const problem = useSession((state) => state.problem);

  return (
    <div className="flex h-full flex-col">
      <div className="flex min-h-0 flex-1 overflow-y-auto">
        <div className="m-auto w-full max-w-lg animate-rise px-6 pt-2 pb-14">
          <Gem className="mx-auto size-16 drop-shadow-[0_8px_30px_rgb(168_85_247/0.55)]" />
          <h1 className="mt-5 text-center text-2xl font-bold tracking-tight">Connect Amethyst to Apple Music</h1>
          <p className="mx-auto mt-2 max-w-sm text-center text-dim">
            This needs a paid Apple Developer membership. Without one, use Apple Music in the sidebar instead. A token lasts
            for up to six months.
          </p>

          {problem && (
            <p role="alert" className="mt-6 flex items-start gap-2.5 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3">
              <CircleAlert size={17} className="mt-px shrink-0 text-warn" aria-hidden />
              {problem}
            </p>
          )}

          <ol className="mt-7 flex flex-col gap-4">
            <Step number={1} title="Create a MusicKit key">
              In your Apple Developer account, add a key with Media Services turned on and download it.{' '}
              <button
                type="button"
                onClick={() => actions.openExternal(APPLE_KEYS)}
                className="rounded text-accent-ink hover:underline"
              >
                Open Apple’s key page
              </button>
            </Step>
            <Step number={2} title="Turn the key into a token">
              Fill in your Team ID, Key ID and the key’s path in the <Code>.env</Code> file, then run{' '}
              <Code>npm run token</Code>.
            </Step>
            <Step number={3} title="Paste the token here" />
          </ol>
          <div className="mt-4 rounded-2xl border border-line bg-white/[0.04] p-4">
            <TokenForm submitLabel="Connect" />
          </div>
        </div>
      </div>
    </div>
  );
}

function Step({ number, title, children }: { number: number; title: string; children?: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent/20 text-sm font-semibold text-accent-ink">
        {number}
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="font-semibold">{title}</p>
        {children && <p className="mt-0.5 text-dim">{children}</p>}
      </div>
    </li>
  );
}

function Code({ children }: { children: string }) {
  return <code className="rounded bg-fill-strong px-1.5 py-0.5 font-mono text-sm text-ink select-text">{children}</code>;
}
