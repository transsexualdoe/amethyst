import { X } from 'lucide-react';
import { useSettings, useUi } from '@/app/stores';
import { HapticsPanel } from '@/components/haptics/panel';
import { IconButton } from '@/components/ui/buttons';
import { LyricsPanel } from './lyrics';
import { QueuePanel } from './queue';

const DRAWERS = {
  queue: { title: 'Up Next', Panel: QueuePanel },
  lyrics: { title: 'Lyrics', Panel: LyricsPanel },
  haptics: { title: 'Haptics', Panel: HapticsPanel },
};

/** The panel on the right. */
export function Drawer() {
  const drawer = useUi((state) => state.drawer);
  const close = useUi((state) => state.closeDrawer);
  const hasHaptics = useSettings((state) => state.settings.haptics.enabled);
  if (!drawer || (drawer === 'haptics' && !hasHaptics)) return null;
  const { title, Panel } = DRAWERS[drawer];

  return (
    <aside
      aria-label={title}
      className="glass flex w-80 shrink-0 animate-fade flex-col border-l border-line"
    >
      <header className="flex h-12 shrink-0 items-center justify-between pr-2.5 pl-5">
        <h2 className="text-lg font-semibold">{title}</h2>
        <IconButton icon={X} label={`Close ${title}`} onClick={close} />
      </header>
      <div className="flex min-h-0 flex-1">
        <Panel />
      </div>
    </aside>
  );
}
