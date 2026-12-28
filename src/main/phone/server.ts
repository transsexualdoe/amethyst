import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { answerPhone, type PhoneServices } from './answer';

export class PhoneServer {
  #starting?: Promise<unknown>;
  readonly #services: PhoneServices;
  readonly #active = new Map<ServerResponse, string>();
  readonly #server = createServer((request, response) => {
    void this.#serve(request, response).catch(() => {
      // A phone can leave Wi-Fi, seek or skip while a file is being sent.
      if (response.destroyed) return;
      if (response.headersSent) response.destroy();
      else response.writeHead(500).end();
    });
  });

  constructor(services: PhoneServices) {
    this.#services = services;
  }

  async listen(port: number, host = '0.0.0.0'): Promise<number> {
    this.#server.listen(port, host);
    this.#starting = once(this.#server, 'listening');
    await this.#starting;
    const address = this.#server.address();
    if (!address || typeof address === 'string') throw new Error('No listening address.');
    return address.port;
  }

  dropPhone(id: string): void {
    for (const [response, phone] of this.#active) {
      if (phone === id) response.destroy();
    }
  }

  async close(): Promise<void> {
    // Node can still be resolving the bind address when the switch goes off.
    if (!this.#server.listening) await this.#starting?.catch(() => {});
    if (!this.#server.listening) return;
    const closed = once(this.#server, 'close');
    this.#server.close();
    this.#server.closeAllConnections();
    await closed;
  }

  async #serve(input: IncomingMessage, output: ServerResponse): Promise<void> {
    const { method, url, socket } = input;
    if (!url?.startsWith('/') || (method !== 'GET' && method !== 'HEAD' && method !== 'POST')) {
      output.writeHead(404).end();
      return;
    }
    const headers = new Headers();
    for (const name of ['host', 'origin', 'cookie', 'user-agent', 'range', 'content-length']) {
      const value = input.headers[name];
      if (typeof value === 'string') headers.set(name, value);
    }
    // Never use an unchecked Host as the base URL. Only the path is needed for routing.
    const options = {
      method, headers,
      body: method === 'POST' ? Readable.toWeb(input, { strategy: { highWaterMark: 0 } }) : undefined,
      duplex: 'half' as const,
    };
    const request = new Request('http://localhost' + url, options);
    const response = await answerPhone(request, socket.remoteAddress, {
      ...this.#services,
      port: socket.localPort!,
      onAuthorized: (id) => {
        this.#active.set(output, id);
        output.once('close', () => this.#active.delete(output));
      },
      onSong: () => { if (!output.destroyed) this.#services.onSong(); },
    });
    if (output.destroyed) {
      await response.body?.cancel();
      return;
    }
    if (!input.complete) output.setHeader('Connection', 'close');
    output.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) await pipeline(response.body, output);
    else output.end();
  }
}
