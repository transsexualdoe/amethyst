import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useState } from 'react';

interface SliderProps {
  label: string;
  value: number;
  max: number;
  /** How far an arrow key moves. */
  step: number;
  valueText: (value: number) => string;
  /** Called while dragging. */
  onChange?: (value: number) => void;
  /** Called when the handle is let go, and for every key press. */
  onCommit?: (value: number) => void;
  isDisabled?: boolean;
  className?: string;
  /** Shown to the left and right, with the value under the pointer while dragging. */
  before?: (value: number) => ReactNode;
  after?: (value: number) => ReactNode;
}

/** Longest time to hold a chosen position while the player catches up with it. */
const SETTLE_MS = 700;

export function Slider(props: SliderProps) {
  const { label, value, max, step, valueText, onChange, onCommit, isDisabled = false, className = '', before, after } = props;
  const [held, setHeld] = useState<{ value: number; isDragging: boolean } | null>(null);
  const shown = held?.value ?? value;
  const percent = max > 0 ? Math.min(Math.max((shown / max) * 100, 0), 100) : 0;

  const hasCaughtUp = held !== null && !held.isDragging && Math.abs(value - held.value) <= max / 100;
  useEffect(() => {
    if (!held || held.isDragging) return;
    const timer = setTimeout(() => setHeld(null), hasCaughtUp ? 0 : SETTLE_MS);
    return () => clearTimeout(timer);
  }, [held, hasCaughtUp]);

  const valueAt = (event: PointerEvent<HTMLDivElement>): number => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.min(Math.max((event.clientX - left) / width, 0), 1) * max;
  };

  const drag = (event: PointerEvent<HTMLDivElement>) => {
    const next = valueAt(event);
    setHeld({ value: next, isDragging: true });
    onChange?.(next);
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || isDisabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag(event);
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!held?.isDragging) return;
    const next = valueAt(event);
    setHeld({ value: next, isDragging: false });
    onCommit?.(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.altKey || event.metaKey || isDisabled) return;
    const targets: Record<string, number> = {
      ArrowRight: shown + step,
      ArrowUp: shown + step,
      ArrowLeft: shown - step,
      ArrowDown: shown - step,
      PageUp: shown + step * 5,
      PageDown: shown - step * 5,
      Home: 0,
      End: max,
    };
    const target = targets[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = Math.min(Math.max(target, 0), max);
    setHeld({ value: next, isDragging: false });
    onChange?.(next);
    onCommit?.(next);
  };

  return (
    <>
      {before?.(shown)}
      <div
        role="slider"
        tabIndex={isDisabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={Math.round(max * 100) / 100}
        aria-valuenow={Math.round(shown * 100) / 100}
        aria-valuetext={valueText(shown)}
        aria-disabled={isDisabled}
        data-dragging={held?.isDragging || undefined}
        className={`slider no-drag rounded-full ${className}`}
        style={{ '--value': percent } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={(event) => held?.isDragging && drag(event)}
        onPointerUp={onPointerUp}
        onPointerCancel={() => setHeld(null)}
        onKeyDown={onKeyDown}
      >
        <div className="slider-track">
          <div className="slider-fill" />
        </div>
        <div className="slider-thumb" />
      </div>
      {after?.(shown)}
    </>
  );
}
