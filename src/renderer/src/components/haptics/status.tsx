import type { HapticsStatus } from '@shared/haptics';
import { useHaptics } from '@/app/stores';

const COLORS: Record<HapticsStatus['connection'], string> = {
  off: 'bg-faint',
  connecting: 'bg-warn animate-pulse',
  waiting: 'bg-warn',
  connected: 'bg-good',
  'bad-address': 'bg-danger',
};

const TEXTS: Record<HapticsStatus['connection'], string> = {
  off: 'Off',
  connecting: 'Connecting to Intiface…',
  waiting: 'Intiface was not found. Start its server, and Amethyst will connect.',
  connected: 'Connected to Intiface',
  'bad-address': 'The address has to start with ws:// or wss://',
};

/** The state of the connection to Intiface Central. */
export function HapticsStatusLine() {
  const connection = useHaptics((state) => state.report.connection);
  return (
    <p role="status" data-state={connection} className="flex items-center gap-2 text-sm text-dim">
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${COLORS[connection]}`} />
      {TEXTS[connection]}
    </p>
  );
}
