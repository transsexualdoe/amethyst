import { DEFAULT_HAPTICS, type HapticsSettings, STOP_SHORTCUT } from '@shared/haptics';
import { useId, useState } from 'react';
import { useApp, useHaptics, useSettings } from '@/app/stores';
import { Row, Section } from '@/components/settings/section';
import { Button, Switch } from '@/components/ui/buttons';
import { LimitSlider } from './slider-row';
import { HapticsStatusLine } from './status';

/** Connects devices through Intiface Central. What they follow is chosen in the Haptics panel. */
export function HapticsSection() {
  const { report } = useApp();
  const haptics = useSettings((state) => state.settings.haptics);
  const update = useSettings((state) => state.update);
  const change = (patch: Partial<HapticsSettings>) => void update({ haptics: patch }).catch(report);
  const hasShortcut = useHaptics((state) => state.report.hasShortcut);

  return (
    <Section title="Haptic devices">
      <Row
        title="Follow the music with haptic devices"
        control={<Switch label="Haptic devices" isOn={haptics.enabled} onChange={(enabled) => change({ enabled })} />}
      >
        <HapticsStatusLine />
        <p className="mt-0.5 text-faint">Works with buttplug.io devices through the free app Intiface Central.</p>
      </Row>
      {haptics.enabled && (
        <>
          <Devices />
          <div className="px-4 py-3">
            <LimitSlider value={haptics.maxIntensity} onCommit={(maxIntensity) => change({ maxIntensity })} />
            <p className="mt-1 text-sm text-faint">
              No device ever goes above this.{' '}
              {hasShortcut
                ? `${STOP_SHORTCUT} stops all devices, in any program.`
                : `${STOP_SHORTCUT} stops all devices while Amethyst is in front. Another program already uses it elsewhere.`}
            </p>
          </div>
        </>
      )}
      <Address url={haptics.url} onSave={(url) => change({ url })} />
    </Section>
  );
}

function Devices() {
  const { report } = useApp();
  const devices = useHaptics((state) => state.report.devices);
  const isConnected = useHaptics((state) => state.report.connection === 'connected');
  const scan = useHaptics((state) => state.scan);
  return (
    <Row
      title="Devices"
      control={
        <Button disabled={!isConnected} onClick={() => void scan().catch(report)}>
          Search
        </Button>
      }
    >
      {devices.length === 0 ? (
        'None yet. Turn one on and search for it.'
      ) : (
        <ul aria-label="Devices">
          {devices.map(({ index, name, isSupported }) => (
            <li key={index}>{isSupported ? name : `${name} (cannot vibrate, so it is not used)`}</li>
          ))}
        </ul>
      )}
    </Row>
  );
}

function Address({ url, onSave }: { url: string; onSave: (url: string) => void }) {
  const fieldId = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const isWaiting = useHaptics((state) => state.report.connection === 'waiting');
  const reconnect = useHaptics((state) => state.reconnect);

  const save = () => {
    const next = draft?.trim() || DEFAULT_HAPTICS.url;
    if (draft !== null && next !== url) onSave(next);
    setDraft(null);
  };

  return (
    <div className="px-4 py-3">
      <label htmlFor={fieldId} className="font-medium">
        Intiface address
      </label>
      <div className="mt-2 flex gap-2">
        <input
          id={fieldId}
          type="text"
          spellCheck={false}
          autoComplete="off"
          placeholder={DEFAULT_HAPTICS.url}
          value={draft ?? url}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          className="h-8 min-w-0 flex-1 rounded-lg border border-line-strong bg-black/30 px-3 font-mono text-sm transition outline-none placeholder:text-faint/70 focus:border-accent focus:ring-3 focus:ring-accent/25"
        />
        {isWaiting && <Button onClick={reconnect}>Try Again</Button>}
      </div>
    </div>
  );
}
