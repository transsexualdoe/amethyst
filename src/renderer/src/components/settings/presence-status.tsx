import type { PresenceStatus } from '@shared/presence';
import { useSettings } from '@/app/stores';

const COLORS: Record<PresenceStatus['state'], string> = {
  off: 'bg-faint',
  'needs-id': 'bg-warn',
  connecting: 'bg-warn animate-pulse',
  waiting: 'bg-warn',
  connected: 'bg-good',
  rejected: 'bg-danger',
};

/** The state of the connection to Discord, for people who have set it up. */
export function PresenceDot({ className = '' }: { className?: string }) {
  const { state } = useSettings((settings) => settings.presence);
  if (state === 'off' || state === 'needs-id') return null;
  return <span aria-hidden className={`block size-2 rounded-full ${COLORS[state]} ${className}`} />;
}

export function PresenceStatusLine() {
  const presence = useSettings((settings) => settings.presence);
  return (
    <p role="status" data-state={presence.state} className="flex items-center gap-2 text-sm text-dim">
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${COLORS[presence.state]}`} />
      {describe(presence)}
    </p>
  );
}

function describe(presence: PresenceStatus): string {
  switch (presence.state) {
    case 'off':
      return 'Off';
    case 'needs-id':
      return 'Enter your Application ID to connect';
    case 'connecting':
      return 'Connecting to Discord…';
    case 'waiting':
      return 'Discord is not running. Amethyst will connect as soon as it is.';
    case 'connected':
      return presence.user ? `Connected as ${presence.user}` : 'Connected';
    case 'rejected':
      return presence.reason;
  }
}
