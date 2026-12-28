import type { HapticsSettings } from './haptics';

export type ValueSource = 'saved' | 'environment' | 'none';
export type DiscordIdSource = 'saved' | 'environment' | 'built-in';

/** How large everything is drawn, from small to large. */
export const TEXT_SIZES = ['normal', 'large', 'larger'] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

/** Settings as the page sees them. The developer token itself is not included. */
export interface PublicSettings {
  developerToken: { source: ValueSource };
  discord: {
    enabled: boolean;
    /** Whether the listener has said yes or no. Until then it stays off. */
    isDecided: boolean;
    clientId: string;
    clientIdSource: DiscordIdSource;
  };
  lyrics: { useLrclib: boolean };
  haptics: HapticsSettings;
  webPlayer: { enabled: boolean };
  phone: { enabled: boolean };
  /** Whether to look for details that the listener's own files lack. */
  files: { lookUp: boolean };
  appearance: { textSize: TextSize };
}

export interface SettingsPatch {
  discord?: { enabled?: boolean; clientId?: string };
  lyrics?: { useLrclib?: boolean };
  haptics?: Partial<HapticsSettings>;
  webPlayer?: { enabled?: boolean };
  phone?: { enabled: boolean };
  files?: { lookUp?: boolean };
  appearance?: { textSize: TextSize };
}
