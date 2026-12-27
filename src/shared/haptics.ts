export type HapticsMode = 'sound' | 'tap' | 'pattern';
export type SoundTarget = 'bass' | 'loudness' | 'beat';
export type PatternName = 'pulse' | 'wave' | 'ramp' | 'heartbeat' | 'steady';

/** Every share is a number from 0 to 1. */
export interface HapticsSettings {
  enabled: boolean;
  /** Where Intiface Central listens. */
  url: string;
  /** No device ever runs faster than this share of its full speed. */
  maxIntensity: number;
  mode: HapticsMode;
  follow: SoundTarget;
  sensitivity: number;
  smoothing: number;
  autoLevel: boolean;
  pattern: PatternName;
  /** How often a pattern repeats in a minute, when no tempo sets the pace. */
  patternSpeed: number;
  patternIntensity: number;
}

export const DEFAULT_HAPTICS: HapticsSettings = {
  enabled: false,
  url: 'ws://127.0.0.1:12345',
  maxIntensity: 0.5,
  mode: 'sound',
  follow: 'bass',
  sensitivity: 0.5,
  smoothing: 0.3,
  autoLevel: true,
  pattern: 'pulse',
  patternSpeed: 60,
  patternIntensity: 0.7,
};

export interface HapticDevice {
  index: number;
  name: string;
  /** Whether it has a motor whose speed can be set. */
  isSupported: boolean;
}

/** Why the devices stay still until the user says otherwise. */
export type StopReason = 'button' | 'connection-lost';

export interface HapticsStatus {
  connection: 'off' | 'connecting' | 'waiting' | 'connected' | 'bad-address';
  devices: HapticDevice[];
  stopped: StopReason | null;
}

/** The status, as the page sees it. */
export interface HapticsReport extends HapticsStatus {
  /** Whether the stop shortcut works in every window. Another program may already use it. */
  hasShortcut: boolean;
}

/** Stops the devices from anywhere in the system. */
export const STOP_SHORTCUT = 'Ctrl+Shift+F12';

/** A tapped tempo. `offsetMs` is the place of one beat in the song. */
export interface Tempo {
  bpm: number;
  offsetMs: number;
}

export function isIntifaceUrl(url: string): boolean {
  return URL.canParse(url) && ['ws:', 'wss:'].includes(new URL(url).protocol);
}
