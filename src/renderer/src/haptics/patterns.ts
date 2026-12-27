import type { PatternName } from '@shared/haptics';

export const PATTERNS: { name: PatternName; label: string }[] = [
  { name: 'pulse', label: 'Pulse' },
  { name: 'wave', label: 'Wave' },
  { name: 'ramp', label: 'Ramp' },
  { name: 'heartbeat', label: 'Heartbeat' },
  { name: 'steady', label: 'Steady' },
];

/** How strong a pattern is at a beat, from 0 to 1. Beats before the song starts are negative. */
export function patternLevel(name: PatternName, beats: number): number {
  /** The place within a phrase of some beats. */
  const within = (length: number) => ((beats % length) + length) % length;
  switch (name) {
    case 'pulse':
      return within(1) < 0.4 ? 1 : 0;
    case 'wave':
      return (1 - Math.cos(Math.PI * beats)) / 2;
    case 'ramp':
      return within(4) / 4;
    case 'heartbeat': {
      const beat = within(2);
      if (beat < 0.25) return 1;
      return beat >= 0.5 && beat < 0.75 ? 0.6 : 0;
    }
    case 'steady':
      return 1;
  }
}
