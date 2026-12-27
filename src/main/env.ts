import { join } from 'node:path';
import { cleanDeveloperToken } from '@shared/developer-token';
import { app } from 'electron';

export interface Environment {
  developerToken: string | undefined;
  discordClientId: string | undefined;
  discordSocketPath: string | undefined;
}

/**
 * Reads settings from the environment. When run from source, a `.env` file in
 * the project folder is read too; it never overrides real variables. An
 * installed copy of the app is set up on its Settings screen instead.
 */
export function loadEnvironment(): Environment {
  if (!app.isPackaged) {
    try {
      process.loadEnvFile(join(app.getAppPath(), '.env'));
    } catch {
      // Having no .env file is fine.
    }
  }
  const token = read('APPLE_DEVELOPER_TOKEN');
  return {
    developerToken: token && cleanDeveloperToken(token),
    discordClientId: read('DISCORD_CLIENT_ID'),
    discordSocketPath: read('DISCORD_IPC_PATH'),
  };
}

function read(name: string): string | undefined {
  return process.env[name]?.trim() || undefined;
}
