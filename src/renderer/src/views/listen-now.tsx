import { Sparkles } from 'lucide-react';
import { useActions, useApp, useSession } from '@/app/stores';
import { Shelf } from '@/components/browse/shelf';
import { Centered } from '@/components/ui/centered';
import { Page, PageHeader } from '@/components/shell/page';
import { Button } from '@/components/ui/buttons';
import { EmptyState, Problem, SkeletonShelf } from '@/components/ui/feedback';
import { useRemote } from '@/hooks/use-remote';
import type { Shelf as ShelfData } from '@/musickit/catalog';

/** Music chosen for the listener, or the charts for somebody who has not signed in. */
export function ListenNowView() {
  const { catalog } = useApp();
  const isSignedIn = useSession((state) => state.isSignedIn);
  const { data, error, reload } = useRemote<{ shelves: ShelfData[] }>(
    isSignedIn ? 'home' : 'browse:',
    (signal) => (isSignedIn ? catalog.home(signal) : catalog.browse(undefined, signal)),
  );

  return (
    <Page label="Listen Now">
      <PageHeader title="Listen Now" />
      {!isSignedIn && <SignInCard />}
      {error ? (
        <Centered>
          <Problem error={error} onRetry={reload} />
        </Centered>
      ) : !data ? (
        <>
          <SkeletonShelf />
          <div className="h-8" />
          <SkeletonShelf />
        </>
      ) : data.shelves.length === 0 ? (
        <Centered>
          <EmptyState icon={Sparkles} title="Nothing to suggest yet">
            Apple needs to hear what you like first. Browse is a good place to start.
          </EmptyState>
        </Centered>
      ) : (
        data.shelves.map((shelf, index) => <Shelf key={`${index}:${shelf.title}`} {...shelf} />)
      )}
    </Page>
  );
}

function SignInCard() {
  const actions = useActions();
  const isSigningIn = useSession((state) => state.isSigningIn);
  return (
    <section className="mx-7 mb-6 flex items-center justify-between gap-6 overflow-hidden rounded-2xl border border-accent/30 bg-linear-to-r from-accent/25 to-accent-deep/5 px-6 py-5">
      <div>
        <h2 className="text-lg font-semibold">Make it yours</h2>
        <p className="mt-0.5 text-dim">Sign in for full songs, your library, and music picked for you.</p>
      </div>
      <Button variant="primary" disabled={isSigningIn} onClick={() => void actions.signIn()}>
        {isSigningIn ? 'Signing In…' : 'Sign In'}
      </Button>
    </section>
  );
}
