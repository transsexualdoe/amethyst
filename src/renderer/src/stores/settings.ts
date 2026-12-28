import { create } from 'zustand';
import type { AmethystBridge, Bootstrap, DrmStatus } from '@shared/bridge';
import type { PresenceStatus } from '@shared/presence';
import type { PhoneReport } from '@shared/phone';
import type { PublicSettings, SettingsPatch } from '@shared/settings';

export interface SettingsState {
  appVersion: string;
  platform: Bootstrap['platform'];
  settings: PublicSettings;
  /** The token in use. MusicKit runs in the page, so the page has to know it. */
  developerToken: string | null;
  /** The live state of the connection to Discord. */
  presence: PresenceStatus;
  phone: PhoneReport;
  removePhone(id: string): Promise<void>;
  newPhoneCode(): Promise<void>;
  drm: DrmStatus;
  /** As it was at the start. */
  isDiscordRunning: boolean;

  update(patch: SettingsPatch): Promise<void>;
  /** Saves a developer token, or forgets the saved one with `null`, and connects with the result. */
  saveToken(token: string | null): Promise<void>;
  reconnectDiscord(): Promise<void>;
}

interface SettingsOptions {
  boot: Bootstrap;
  bridge: AmethystBridge;
  onTokenChanged: (developerToken: string | null) => Promise<void>;
}

export function createSettingsStore({ boot, bridge, onTokenChanged }: SettingsOptions) {
  const store = create<SettingsState>()((set) => ({
    appVersion: boot.appVersion,
    platform: boot.platform,
    settings: boot.settings,
    developerToken: boot.developerToken,
    presence: boot.presence,
    phone: boot.phone,
    removePhone: (id) => bridge.removePhone(id),
    newPhoneCode: () => bridge.newPhoneCode(),
    drm: boot.drm,
    isDiscordRunning: boot.isDiscordRunning,

    update: async (patch) => set({ settings: await bridge.updateSettings(patch) }),
    async saveToken(token) {
      const { settings, developerToken } = await bridge.saveDeveloperToken(token);
      set({ settings, developerToken });
      await onTokenChanged(developerToken);
    },
    reconnectDiscord: () => bridge.reconnectPresence(),
  }));
  bridge.onPresenceStatus((presence) => store.setState({ presence }));
  bridge.onPhoneStatus((phone) => store.setState({ phone }));
  return store;
}
