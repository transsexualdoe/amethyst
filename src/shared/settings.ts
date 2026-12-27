import type { HapticsSettings } from './haptics';

export type ValueSource = 'saved' | 'environment' | 'none';

/** Settings as the page sees them. The developer token itself is not included. */
export interface PublicSettings {
  developerToken: { source: ValueSource };
  discord: { enabled: boolean; clientId: string; clientIdSource: ValueSource };
  lyrics: { useLrclib: boolean };
  haptics: HapticsSettings;
  webPlayer: { enabled: boolean };
  /** Whether to look for details that the listener's own files lack. */
  files: { lookUp: boolean };
}

export interface SettingsPatch {
  discord?: { enabled?: boolean; clientId?: string };
  lyrics?: { useLrclib?: boolean };
  haptics?: Partial<HapticsSettings>;
  webPlayer?: { enabled?: boolean };
  files?: { lookUp?: boolean };
}
