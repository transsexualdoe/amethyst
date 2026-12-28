import type { LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

interface IconButtonProps extends Omit<ComponentProps<'button'>, 'children'> {
  icon: LucideIcon;
  label: string;
  /** Icon size in pixels. */
  size?: number;
  /** For buttons that switch something on and off. */
  isOn?: boolean;
  /** Fills the shape, for playback symbols. */
  isFilled?: boolean;
}

export function IconButton({
  icon: Icon,
  label,
  size = 16,
  isOn,
  isFilled = false,
  className = '',
  ...props
}: IconButtonProps) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={isOn}
      className={`no-drag relative inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 phone:min-h-12 phone:min-w-12 transition active:scale-90 disabled:pointer-events-none disabled:opacity-35 ${
        isOn ? 'text-accent hover:bg-accent/15' : 'text-dim hover:bg-fill-strong hover:text-ink'
      } ${className}`}
      {...props}
    >
      <Icon size={size} strokeWidth={isFilled ? 1.5 : 2} fill={isFilled ? 'currentColor' : 'none'} aria-hidden />
    </button>
  );
}

interface ButtonProps extends ComponentProps<'button'> {
  variant?: 'primary' | 'secondary' | 'danger' | 'plain';
  icon?: LucideIcon;
  children: ReactNode;
}

const VARIANTS: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary:
    'bg-linear-to-b from-accent to-accent-deep text-white shadow-[0_4px_16px_-4px_rgb(168_85_247/0.6)] hover:brightness-110',
  secondary: 'bg-fill-strong text-ink hover:bg-white/18',
  danger: 'bg-danger/20 text-danger hover:bg-danger/30',
  plain: 'text-accent-ink hover:bg-accent/15',
};

export function Button({ variant = 'secondary', icon: Icon, className = '', children, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`no-drag inline-flex h-8 phone:h-11 phone:rounded-xl phone:px-4.5 shrink-0 items-center justify-center gap-2 rounded-lg px-3.5 font-medium whitespace-nowrap transition active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
      {...props}
    >
      {Icon && <Icon size={14} strokeWidth={2.2} aria-hidden />}
      {children}
    </button>
  );
}

interface SegmentedProps<T extends string> {
  label: string;
  value: T;
  /** Options without an icon show their name. */
  options: readonly { value: T; label: string; icon?: LucideIcon }[];
  onChange: (value: T) => void;
}

/** A small switch between a few options. */
export function Segmented<T extends string>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div role="group" aria-label={label} className="no-drag flex rounded-lg bg-fill p-0.5">
      {options.map(({ value: option, label: optionLabel, icon: Icon }) => (
        <button
          key={option}
          type="button"
          title={optionLabel}
          aria-label={optionLabel}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={`rounded-md py-1 transition ${Icon ? 'px-2.5' : 'flex-auto px-1.5 text-sm'} ${
            option === value ? 'bg-accent text-white shadow-sm' : 'text-dim hover:text-ink'
          }`}
        >
          {Icon ? <Icon size={14} aria-hidden /> : optionLabel}
        </button>
      ))}
    </div>
  );
}

interface SwitchProps {
  label: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  describedBy?: string;
}

export function Switch({ label, isOn, onChange, describedBy }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      aria-describedby={describedBy}
      onClick={() => onChange(!isOn)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${isOn ? 'bg-accent' : 'bg-white/18'}`}
    >
      <span
        className={`absolute top-0.5 left-0.5 size-[18px] rounded-full bg-white shadow transition-transform ${
          isOn ? 'translate-x-4' : ''
        }`}
      />
    </button>
  );
}
