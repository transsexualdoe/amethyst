import { WifiOff } from 'lucide-react';
import { useApp, useSession, useSettings } from '@/app/stores';
import { Centered } from '@/components/ui/centered';
import { Button } from '@/components/ui/buttons';
import { EmptyState } from '@/components/ui/feedback';

export function ConnectionProblem() {
  const { session } = useApp();
  const problem = useSession((state) => state.problem);
  const token = useSettings((state) => state.developerToken);
  return (
    <Centered>
      <EmptyState
        icon={WifiOff}
        title="Apple Music is out of reach"
        action={
          <Button variant="primary" onClick={() => void session.getState().connect(token)}>
            Try Again
          </Button>
        }
      >
        {problem}
      </EmptyState>
    </Centered>
  );
}
