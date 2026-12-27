import type { Socket } from 'node:net';
import { Client, type SetActivity } from '@xhayper/discord-rpc';

export interface DiscordConnection {
  /** Username of the signed-in Discord user. */
  readonly user: string | undefined;
  /** Shows an activity, or removes it when given `null`. */
  setActivity(activity: SetActivity | null): Promise<void>;
  /** Hangs up. `onClose` is not called for this. */
  close(): void;
}

export interface ConnectOptions {
  clientId: string;
  /** Overrides the standard places to look for Discord's socket. */
  socketPath?: string | undefined;
  /** Called once if Discord goes away after connecting. */
  onClose: () => void;
}

/** Discord is running but does not accept this application ID. */
export class DiscordRejectedError extends Error {}

const INVALID_CLIENT_ID = 4000;

/** Parts of the library's transport that it keeps private. */
interface TransportInternals {
  socket?: Socket;
  heartbeatTimer?: NodeJS.Timeout;
  timeoutTimer?: NodeJS.Timeout;
}

/**
 * Opens one connection to the Discord app on this computer.
 *
 * The library does not notice when Discord quits: it returns early from its own
 * clean-up, reports nothing and leaves its heartbeat running. It also leaves
 * the socket without an error handler, which would bring down the whole app. So
 * this function watches the socket itself and stops those timers.
 */
export async function connectToDiscord(options: ConnectOptions): Promise<DiscordConnection> {
  const { clientId, socketPath, onClose } = options;
  const client = new Client({
    clientId,
    ...(socketPath && {
      transport: { type: 'ipc' as const, pathList: [{ platform: [process.platform], format: () => socketPath }] },
    }),
  });
  const transport = client.transport as unknown as TransportInternals;

  let isOpen = true;
  let isReady = false;
  let refusal: string | undefined;

  const release = (): boolean => {
    if (!isOpen) return false;
    isOpen = false;
    clearInterval(transport.heartbeatTimer);
    clearTimeout(transport.timeoutTimer);
    transport.socket?.destroy();
    return true;
  };

  client.transport.on('open', () => {
    transport.socket?.on('error', () => {
      // “close” always follows and is where this is handled.
    });
    transport.socket?.once('close', () => {
      if (release() && isReady) onClose();
    });
  });
  client.transport.on('close', (reason) => {
    if (typeof reason === 'object' && reason.code === INVALID_CLIENT_ID) refusal = reason.message;
  });

  try {
    await client.login();
  } catch (error) {
    release();
    if (refusal) throw new DiscordRejectedError(refusal);
    throw error;
  }

  const { user } = client;
  if (!isOpen || !user) {
    release();
    throw new Error('Discord hung up while connecting.');
  }
  isReady = true;

  return {
    user: user.username,
    async setActivity(activity) {
      if (activity) await user.setActivity(activity);
      else await user.clearActivity();
    },
    close: () => void release(),
  };
}
