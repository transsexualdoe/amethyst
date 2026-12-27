import { BUILT_IN_DISCORD_ID } from '@shared/discord';
import { DEFAULT_HAPTICS } from '@shared/haptics';
import type { DiscordIdSource, PublicSettings, SettingsPatch, ValueSource } from '@shared/settings';
import { z } from 'zod';
import { hapticsSettingsSchema } from '../schemas';
import { JsonFile } from './json-file';

const UNDECIDED_DISCORD = { enabled: false, isDecided: false };
const DEFAULT_WEB_PLAYER = { enabled: true };
const DEFAULT_FILES = { lookUp: true };

const storedSettingsSchema = z.object({
  /** Encrypted by the operating system, then base64. */
  developerToken: z.string().optional(),
  discord: z
    .object({ enabled: z.boolean(), isDecided: z.boolean().optional(), clientId: z.string().optional() })
    .transform((saved) => {
      // Older versions never asked. They were on by default, which did nothing without an ID.
      const isDecided = saved.isDecided ?? (!saved.enabled || Boolean(saved.clientId));
      return { ...saved, isDecided, enabled: saved.enabled && isDecided };
    }),
  lyrics: z.object({ useLrclib: z.boolean() }),
  // Partly or fully missing in files from older versions.
  haptics: hapticsSettingsSchema
    .partial()
    .optional()
    .transform((saved) => ({ ...DEFAULT_HAPTICS, ...withoutUndefined(saved) })),
  webPlayer: z.object({ enabled: z.boolean() }).default(DEFAULT_WEB_PLAYER),
  files: z.object({ lookUp: z.boolean() }).default(DEFAULT_FILES),
  window: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
      maximized: z.boolean(),
    })
    .optional(),
});

type StoredSettings = z.infer<typeof storedSettingsSchema>;
export type WindowState = NonNullable<StoredSettings['window']>;

/** The operating system's key store. Electron's `safeStorage` fits this. */
export interface Cipher {
  isAvailable(): boolean;
  encrypt(text: string): Buffer;
  decrypt(data: Buffer): string;
}

interface SettingsStoreOptions {
  path: string;
  /** Values from `.env`, used while nothing is saved in the app. */
  environment: { developerToken?: string | undefined; discordClientId?: string | undefined };
  cipher: Cipher;
}

export class SettingsStore {
  readonly #file: JsonFile<StoredSettings>;
  readonly #environment: SettingsStoreOptions['environment'];
  readonly #cipher: Cipher;
  #stored: StoredSettings;
  #savedToken: string | null;

  private constructor(options: SettingsStoreOptions, file: JsonFile<StoredSettings>, stored: StoredSettings) {
    this.#file = file;
    this.#environment = options.environment;
    this.#cipher = options.cipher;
    this.#stored = stored;
    this.#savedToken = this.#decrypt(stored.developerToken);
  }

  static async open(options: SettingsStoreOptions): Promise<SettingsStore> {
    const file = new JsonFile<StoredSettings>(options.path, {
      schema: storedSettingsSchema,
      fallback: () => ({
        discord: UNDECIDED_DISCORD,
        lyrics: { useLrclib: false },
        haptics: DEFAULT_HAPTICS,
        webPlayer: DEFAULT_WEB_PLAYER,
        files: DEFAULT_FILES,
      }),
    });
    return new SettingsStore(options, file, await file.read());
  }

  /** What the page may see. The token is left out on purpose. */
  get public(): PublicSettings {
    return {
      developerToken: { source: sourceOf(this.#savedToken, this.#environment.developerToken) },
      discord: {
        enabled: this.#stored.discord.enabled,
        isDecided: this.#stored.discord.isDecided,
        ...discordId(this.#stored.discord.clientId, this.#environment.discordClientId),
      },
      lyrics: { ...this.#stored.lyrics },
      haptics: { ...this.#stored.haptics },
      webPlayer: { ...this.#stored.webPlayer },
      files: { ...this.#stored.files },
    };
  }

  get developerToken(): string | null {
    return this.#savedToken ?? (this.#environment.developerToken || null);
  }

  get window(): WindowState | undefined {
    return this.#stored.window;
  }

  async update(patch: SettingsPatch): Promise<void> {
    await this.#save({
      ...this.#stored,
      discord: {
        ...this.#stored.discord,
        ...withoutUndefined(patch.discord),
        ...(patch.discord?.enabled !== undefined && { isDecided: true }),
      },
      lyrics: { ...this.#stored.lyrics, ...withoutUndefined(patch.lyrics) },
      haptics: { ...this.#stored.haptics, ...withoutUndefined(patch.haptics) },
      webPlayer: { ...this.#stored.webPlayer, ...withoutUndefined(patch.webPlayer) },
      files: { ...this.#stored.files, ...withoutUndefined(patch.files) },
    });
  }

  async saveDeveloperToken(token: string | null): Promise<void> {
    const { developerToken: _previous, ...rest } = this.#stored;
    if (token === null) {
      this.#savedToken = null;
      await this.#save(rest);
      return;
    }
    if (!this.#cipher.isAvailable()) {
      throw new Error(
        'This computer has no secure storage available, so the token was not saved. Put it in the .env file instead.',
      );
    }
    const encrypted = this.#cipher.encrypt(token).toString('base64');
    this.#savedToken = token;
    await this.#save({ ...rest, developerToken: encrypted });
  }

  async saveWindow(window: WindowState): Promise<void> {
    await this.#save({ ...this.#stored, window });
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }

  async #save(next: StoredSettings): Promise<void> {
    this.#stored = next;
    await this.#file.write(next);
  }

  /** Fails when the profile was copied from another computer or account. */
  #decrypt(encrypted: string | undefined): string | null {
    if (!encrypted) return null;
    try {
      return this.#cipher.decrypt(Buffer.from(encrypted, 'base64')) || null;
    } catch {
      console.warn('The saved developer token could not be decrypted on this computer, so it has to be entered again.');
      return null;
    }
  }
}

function sourceOf(saved: string | null | undefined, environment: string | undefined): ValueSource {
  if (saved) return 'saved';
  return environment ? 'environment' : 'none';
}

function discordId(saved: string | undefined, environment: string | undefined) {
  const clientId = saved || environment || BUILT_IN_DISCORD_ID;
  let clientIdSource: DiscordIdSource = saved ? 'saved' : 'environment';
  if (clientId === BUILT_IN_DISCORD_ID) clientIdSource = 'built-in';
  return { clientId, clientIdSource };
}

function withoutUndefined<T extends object>(patch: T | undefined): Partial<T> {
  return Object.fromEntries(Object.entries(patch ?? {}).filter(([, value]) => value !== undefined)) as Partial<T>;
}
