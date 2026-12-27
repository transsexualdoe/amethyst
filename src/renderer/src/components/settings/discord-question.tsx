import { useApp, useSettings } from '@/app/stores';
import { Button } from '@/components/ui/buttons';
import { Dialog } from '@/components/ui/dialog';

/** Asked once, at the first start. Closing it without choosing is a no. */
export function DiscordQuestion() {
  const { report } = useApp();
  const update = useSettings((state) => state.update);
  const answer = (enabled: boolean) => void update({ discord: { enabled } }).catch(report);

  return (
    <Dialog title="Show your music on Discord?" onClose={() => answer(false)}>
      <div className="flex flex-col gap-3 text-sm text-dim">
        <p>
          While Discord is running on this PC, people who can see your profile there also see the song you are playing in
          Amethyst. That includes your own files.
        </p>
        <p>You can change this at any time in Settings.</p>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button data-autofocus onClick={() => answer(false)}>
          No Thanks
        </Button>
        <Button variant="primary" onClick={() => answer(true)}>
          Show on Discord
        </Button>
      </div>
    </Dialog>
  );
}
