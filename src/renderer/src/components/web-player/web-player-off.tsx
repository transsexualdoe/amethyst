import { Globe } from 'lucide-react';
import { useApp, useSettings } from '@/app/stores';
import { Button } from '@/components/ui/buttons';
import { Centered } from '@/components/ui/centered';
import { EmptyState } from '@/components/ui/feedback';

/** Shown where the web player was, when going back to it after it was turned off. */
export function WebPlayerOff() {
  const { report } = useApp();
  const update = useSettings((state) => state.update);
  return (
    <Centered>
      <EmptyState
        icon={Globe}
        title="Apple Music is turned off"
        action={
          <Button onClick={() => void update({ webPlayer: { enabled: true } }).catch(report)}>Turn On Apple Music</Button>
        }
      >
        You can also turn it on and off in Settings.
      </EmptyState>
    </Centered>
  );
}
