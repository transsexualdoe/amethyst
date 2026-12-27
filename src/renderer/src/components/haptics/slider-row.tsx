import { Slider } from '@/components/ui/slider';

interface SliderRowProps {
  label: string;
  value: number;
  max?: number;
  step?: number;
  valueText?: (value: number) => string;
  onCommit: (value: number) => void;
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

/** A slider under its name, with the value beside it. */
export function SliderRow({ label, value, max = 1, step = 0.05, valueText = percent, onCommit }: SliderRowProps) {
  return (
    <div>
      <p aria-hidden>{label}</p>
      <div className="mt-1 flex items-center gap-3">
        <Slider
          label={label}
          value={value}
          max={max}
          step={step}
          valueText={valueText}
          onCommit={onCommit}
          className="flex-1"
          after={(shown) => (
            <span aria-hidden className="w-16 text-right text-sm text-dim tabular-nums">
              {valueText(shown)}
            </span>
          )}
        />
      </div>
    </div>
  );
}

/** The limit is shown in the panel and in the settings. */
export function LimitSlider({ value, onCommit }: { value: number; onCommit: (value: number) => void }) {
  return <SliderRow label="Maximum intensity" value={value} onCommit={onCommit} />;
}
