/** The page loads the code and pictures of plugins under this scheme. The host is the ID of the plugin. */
export const PLUGINS_SCHEME = 'amethyst-plugin';

/** Starts Amethyst without any plugins, in case one of them breaks it. */
export const SAFE_MODE_SWITCH = 'safe-mode';

/** What `manifest.json` says about a plugin. */
export interface PluginManifest {
  id: string;
  name: string;
  version: string;
  description: string;
  author: string;
  authorUrl?: string | undefined;
  /** The oldest Amethyst it works with. */
  minAppVersion?: string | undefined;
}

export interface InstalledPlugin {
  manifest: PluginManifest;
  /** Whether the listener switched it on. It only runs while plugins are allowed. */
  isOn: boolean;
  hasStyles: boolean;
  /** Why it cannot run. */
  problem?: string;
}

export interface PluginsReport {
  /** Whether the listener clicked through the warning. Nothing runs before that. */
  isAllowed: boolean;
  /** Started with `--safe-mode`: nothing runs until the next start. */
  isSafeMode: boolean;
  plugins: InstalledPlugin[];
  /** Folders that hold no plugin that can be understood. */
  unreadable: { folder: string; problem: string }[];
  /** The plugin that kept Amethyst from starting last time, and was switched off for it. */
  blamed: string | null;
}

export type PluginSource = 'folder' | 'zip';

export type ImportResult =
  | { state: 'cancelled' }
  | { state: 'failed'; problem: string }
  | { state: 'imported'; id: string; name: string; isUpdate: boolean };
