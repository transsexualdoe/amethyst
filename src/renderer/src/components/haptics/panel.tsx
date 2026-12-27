import type { HapticsMode, HapticsSettings, SoundTarget } from '@shared/haptics';
import { CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp, useHaptics, usePlayer, useSettings } from '@/app/stores';
import { Button, Segmented, Switch } from '@/components/ui/buttons';
import type { ConductorState } from '@/haptics/conductor';
import { PATTERNS } from '@/haptics/patterns';
import { describeNotice, tempoKey } from '@/haptics/store';
import { LimitSlider, SliderRow } from './slider-row';
import { HapticsStatusLine } from './status';

const MODES: { value: HapticsMode; label: string }[] = [
  { value: 'sound', label: 'Sound' },
  { value: 'tap', label: 'Tap Tempo' },
  { value: 'pattern', label: 'Pattern' },
];

const TARGETS: { value: SoundTarget; label: string }[] = [
  { value: 'bass', label: 'Bass' },
  { value: 'loudness', label: 'Loudness' },
  { value: 'beat', label: 'Beat' },
];

const PATTERN_OPTIONS = PATTERNS.map(({ name, label }) => ({ value: name, label }));
const SLOWEST_PATTERN = 5;
const TAPS_NEEDED = 4;

/** Chooses what the devices follow. */
export function HapticsPanel() {
  const { report } = useApp();
  const haptics = useSettings((state) => state.settings.haptics);
  const update = useSettings((state) => state.update);
  const change = (patch: Partial<HapticsSettings>) => void update({ haptics: patch }).catch(report);
  const { mode } = haptics;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pt-1 pb-6">
      <Now />
      <LimitSlider value={haptics.maxIntensity} onCommit={(maxIntensity) => change({ maxIntensity })} />
      <Segmented label="Mode" value={mode} options={MODES} onChange={(next) => change({ mode: next })} />

      {mode === 'sound' && (
        <Part title="Sound">
          <Segmented
            label="Follow"
            value={haptics.follow}
            options={TARGETS}
            onChange={(follow) => change({ follow })}
          />
          <SliderRow
            label="Sensitivity"
            value={haptics.sensitivity}
            onCommit={(sensitivity) => change({ sensitivity })}
          />
          <SliderRow label="Smoothing" value={haptics.smoothing} onCommit={(smoothing) => change({ smoothing })} />
          <div className="flex items-center justify-between gap-4">
            <span>Adjust to the volume automatically</span>
            <Switch
              label="Adjust to the volume automatically"
              isOn={haptics.autoLevel}
              onChange={(autoLevel) => change({ autoLevel })}
            />
          </div>
          <p className="text-sm text-faint">
            Everything this PC plays is heard, but only its loudness is used. Nothing is recorded, saved or sent.
          </p>
        </Part>
      )}

      {mode !== 'pattern' && <TapTempoPart isFallback={mode === 'sound'} />}

      <Part title={mode === 'sound' ? 'Pattern, if the sound cannot be heard' : 'Pattern'}>
        <Segmented
          label="Pattern"
          value={haptics.pattern}
          options={PATTERN_OPTIONS}
          onChange={(pattern) => change({ pattern })}
        />
        <SliderRow
          label="Intensity"
          value={haptics.patternIntensity}
          onCommit={(patternIntensity) => change({ patternIntensity })}
        />
        {mode !== 'tap' && (
          <SliderRow
            label="Speed"
            value={haptics.patternSpeed}
            max={240}
            step={5}
            valueText={(value) => `${Math.max(Math.round(value), SLOWEST_PATTERN)}/min`}
            onCommit={(value) => change({ patternSpeed: Math.max(Math.round(value), SLOWEST_PATTERN) })}
          />
        )}
      </Part>
    </div>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold text-accent-ink">{title}</h3>
      {children}
    </section>
  );
}

function Now() {
  const conductor = useHaptics((state) => state.conductor);
  const { connection, devices, stopped } = useHaptics((state) => state.report);
  const limit = useSettings((state) => state.settings.haptics.maxIntensity);
  const level = useHaptics((state) => state.level);
  const notice = describeNotice(conductor);
  const isConnected = connection === 'connected';

  return (
    <section className="flex flex-col gap-2">
      <HapticsStatusLine />
      {isConnected && !devices.some((device) => device.isSupported) && (
        <p className="text-sm text-dim">No device yet. Connect one in Intiface Central.</p>
      )}
      {isConnected && (
        <p className="font-medium">{stopped ? 'Stopped until you resume' : describeActivity(conductor)}</p>
      )}
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-fill-strong">
        <div className="h-full rounded-full bg-accent" style={{ width: `${level * limit * 100}%` }} />
      </div>
      {notice && (
        <p className="flex items-start gap-2 text-sm text-dim">
          <CircleAlert size={14} aria-hidden className="mt-0.5 shrink-0 text-warn" />
          {notice}
        </p>
      )}
    </section>
  );
}

function describeActivity({ active, notice, sound }: ConductorState): string {
  if (notice === 'no-tempo') return 'Waiting for a tempo';
  switch (active) {
    case null:
      return 'Resting until music plays';
    case 'sound':
      return sound === 'hearing' ? 'Following the sound' : 'Listening…';
    case 'tap':
      return 'Following the tapped tempo';
    case 'pattern':
      return 'Following a pattern';
  }
}

function TapTempoPart({ isFallback }: { isFallback: boolean }) {
  const key = usePlayer(tempoKey);
  const isPlaying = usePlayer((state) => state.status === 'playing');
  const tempo = useHaptics((state) => (key === null ? undefined : state.tempos[key]));
  const taps = useHaptics((state) => state.taps);
  const tap = useHaptics((state) => state.tap);
  const clear = useHaptics((state) => state.clearTempo);
  const isCounting = taps > 0 && taps < TAPS_NEEDED;

  return (
    <Part title={isFallback ? 'Tapped tempo, if the sound cannot be heard' : 'Tapped tempo'}>
      <button
        type="button"
        aria-label="Tap the beat"
        disabled={!isPlaying}
        // The press counts, not the release, which comes too late for the beat.
        onPointerDown={(event) => event.button === 0 && tap()}
        onKeyDown={(event) => {
          if (event.key !== ' ' && event.key !== 'Enter') return;
          event.preventDefault();
          if (!event.repeat) tap();
        }}
        className="flex h-20 flex-col items-center justify-center rounded-xl border border-line-strong bg-fill transition select-none hover:bg-fill-strong active:border-accent active:bg-accent/25 disabled:pointer-events-none disabled:opacity-45"
      >
        <span className="text-lg font-semibold">Tap the beat</span>
        <span className="text-sm text-dim">
          {!isPlaying
            ? 'while a song plays'
            : isCounting
              ? `${TAPS_NEEDED - taps} more`
              : 'more taps make it more exact'}
        </span>
      </button>
      {tempo && (
        <div className="flex items-center justify-between">
          <p className="font-medium tabular-nums">{Math.round(tempo.bpm * 10) / 10} BPM</p>
          <Button onClick={clear}>Clear</Button>
        </div>
      )}
    </Part>
  );
}
