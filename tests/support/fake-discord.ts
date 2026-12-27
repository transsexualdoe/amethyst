import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const HANDSHAKE = 0;
const FRAME = 1;
const CLOSE = 2;
const PING = 3;
const PONG = 4;

export interface ReceivedActivity {
  type?: number;
  details?: string;
  state?: string;
  timestamps?: { start?: number; end?: number };
  assets?: { large_image?: string; large_text?: string };
  [key: string]: unknown;
}

/** A private socket path that the real Discord never listens on. */
export function privateSocketPath(): string {
  const name = `amethyst-test-${randomUUID()}`;
  return process.platform === 'win32' ? `\\\\?\\pipe\\${name}` : join(tmpdir(), `${name}.sock`);
}

/**
 * Speaks Discord's local protocol: an 8-byte header (opcode, length) followed
 * by JSON. It records what the app sends, and can hang up or refuse an ID.
 */
export class FakeDiscord {
  readonly path: string;
  readonly clientIds: string[] = [];
  /** Every activity received; `null` means the activity was cleared. */
  readonly activities: (ReceivedActivity | null)[] = [];
  readonly invalidClientIds = new Set<string>();
  readonly #sockets = new Set<Socket>();
  readonly #server: Server;

  private constructor(path: string) {
    this.path = path;
    this.#server = createServer((socket) => this.#accept(socket));
  }

  static async start(path: string = privateSocketPath()): Promise<FakeDiscord> {
    const discord = new FakeDiscord(path);
    await new Promise<void>((resolve, reject) => {
      discord.#server.once('error', reject);
      discord.#server.listen(path, resolve);
    });
    return discord;
  }

  get connections(): number {
    return this.#sockets.size;
  }

  /** What Discord shows on the profile right now. */
  get current(): ReceivedActivity | null {
    return this.activities.at(-1) ?? null;
  }

  /** Hangs up and stops listening, as when the user quits Discord. */
  async stop(): Promise<void> {
    for (const socket of this.#sockets) socket.destroy();
    await new Promise<void>((resolve) => this.#server.close(() => resolve()));
    if (process.platform !== 'win32') await rm(this.path, { force: true });
  }

  #accept(socket: Socket): void {
    this.#sockets.add(socket);
    socket.on('close', () => this.#sockets.delete(socket));
    socket.on('error', () => socket.destroy());

    let buffered = Buffer.alloc(0);
    socket.on('data', (chunk) => {
      buffered = Buffer.concat([buffered, chunk]);
      while (buffered.length >= 8) {
        const length = buffered.readUInt32LE(4);
        if (buffered.length < 8 + length) return;
        const opcode = buffered.readUInt32LE(0);
        const body: unknown = length > 0 ? JSON.parse(buffered.subarray(8, 8 + length).toString()) : null;
        buffered = buffered.subarray(8 + length);
        this.#receive(socket, opcode, body);
      }
    });
  }

  #receive(socket: Socket, opcode: number, body: unknown): void {
    if (opcode === PING) {
      send(socket, PONG, body);
      return;
    }
    if (opcode === HANDSHAKE) {
      const { client_id: clientId } = body as { client_id: string };
      this.clientIds.push(clientId);
      if (this.invalidClientIds.has(clientId)) {
        send(socket, CLOSE, { code: 4000, message: 'Invalid Client ID' });
        socket.end();
        return;
      }
      send(socket, FRAME, {
        cmd: 'DISPATCH',
        evt: 'READY',
        data: { v: 1, config: {}, user: { id: '1', username: 'listener' } },
      });
      return;
    }
    const request = body as { cmd: string; nonce: string; args: { activity?: ReceivedActivity } };
    if (request.cmd === 'SET_ACTIVITY') this.activities.push(request.args.activity ?? null);
    send(socket, FRAME, { cmd: request.cmd, nonce: request.nonce, evt: null, data: request.args.activity ?? null });
  }
}

function send(socket: Socket, opcode: number, body: unknown): void {
  const json = Buffer.from(JSON.stringify(body));
  const header = Buffer.alloc(8);
  header.writeUInt32LE(opcode, 0);
  header.writeUInt32LE(json.length, 4);
  socket.write(Buffer.concat([header, json]));
}
