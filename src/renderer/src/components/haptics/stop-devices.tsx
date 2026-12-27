import { STOP_SHORTCUT } from '@shared/haptics';
import { OctagonX } from 'lucide-react';
import { useHaptics, useSettings } from '@/app/stores';
import { Button } from '@/components/ui/buttons';

/**
 * Stops every device at once. It is part of every screen and every dialog
 * while the feature is on, and never turns into another button, so pressing
 * it twice does no harm.
 */
export function StopDevices({ className = '' }: { className?: string }) {
  const isOn = useSettings((state) => state.settings.haptics.enabled);
  const stop = useHaptics((state) => state.stop);
  if (!isOn) return null;
  return (
    <Button variant="danger" icon={OctagonX} title={`Stop all devices (${STOP_SHORTCUT})`} onClick={stop} className={className}>
      Stop Devices
    </Button>
  );
}

/** The stop button in the sidebar, with the way back above it. */
export function StopDevicesBar() {
  const isOn = useSettings((state) => state.settings.haptics.enabled);
  const stopped = useHaptics((state) => state.report.stopped);
  const resume = useHaptics((state) => state.resume);
  if (!isOn) return null;
  return (
    <div className="flex flex-col gap-1.5 border-t border-line p-2">
      {stopped && (
        <div className="flex items-center justify-between gap-2 pl-2 text-sm text-dim">
          <span role="status">{stopped === 'button' ? 'Devices stopped' : 'Connection lost'}</span>
          <Button variant="plain" onClick={resume} className="px-2.5">
            Resume
          </Button>
        </div>
      )}
      <StopDevices className="w-full" />
    </div>
  );
}
