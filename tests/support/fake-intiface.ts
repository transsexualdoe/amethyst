import type { AddressInfo } from 'node:net';
import { type WebSocket, WebSocketServer } from 'ws';

export interface FakeDevice {
  name: string;
  /** Highest value of each output, for example `{ Vibrate: 20 }`. */
  outputs: Record<string, number>;
}

export type Received = { type: 'output'; device: number; output: string; value: number } | { type: 'stop' } | { type: 'gone' };

/**
 * Speaks the Buttplug protocol (version 4) like Intiface Central. It records
 * what reaches the devices, and stops them when the app hangs up, as Intiface does.
 */
export class FakeIntiface {
  readonly port: number;
  readonly received: Received[] = [];
  devices: Record<number, FakeDevice>;
  clientName: string | undefined;
  scans = 0;
  /** Acts out a server that hangs: it still listens, but answers nothing. */
  isFrozen = false;
  /** The speed each output runs at right now. */
  readonly speeds = new Map<string, number>();
  readonly #server: WebSocketServer;

  private constructor(server: WebSocketServer, devices: Record<number, FakeDevice>) {
    this.#server = server;
    this.port = (server.address() as AddressInfo).port;
    this.devices = devices;
    server.on('connection', (socket) => this.#accept(socket));
  }

  static async start(
    options: { port?: number; devices?: Record<number, FakeDevice>; openDelayMs?: number } = {},
  ): Promise<FakeIntiface> {
    const server = new WebSocketServer({
      host: '127.0.0.1',
      port: options.port ?? 0,
      verifyClient: (_info, accept) => void setTimeout(accept, options.openDelayMs ?? 0, true),
    });
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    return new FakeIntiface(server, options.devices ?? { 0: { name: 'Test Vibrator', outputs: { Vibrate: 20 } } });
  }

  get url(): string {
    return `ws://127.0.0.1:${this.port}`;
  }

  get connections(): number {
    return this.#server.clients.size;
  }

  get isMoving(): boolean {
    return [...this.speeds.values()].some((speed) => speed !== 0);
  }

  /** Every value sent, in order, without the stops. */
  get values(): number[] {
    return this.received.flatMap((entry) => (entry.type === 'output' ? [entry.value] : []));
  }

  get stops(): number {
    return this.received.filter((entry) => entry.type === 'stop').length;
  }

  setDevices(devices: Record<number, FakeDevice>): void {
    this.devices = devices;
    for (const socket of this.#server.clients) reply(socket, { DeviceList: { Id: 0, ...this.#deviceList() } });
  }

  /** Cuts the line without a goodbye, as in a crash. */
  hangUp(): void {
    for (const socket of this.#server.clients) socket.terminate();
  }

  async stop(): Promise<void> {
    this.hangUp();
    await new Promise<void>((resolve) => this.#server.close(() => resolve()));
  }

  #accept(socket: WebSocket): void {
    socket.on('close', () => {
      this.speeds.clear();
      this.received.push({ type: 'gone' });
    });
    socket.on('message', (data) => {
      if (this.isFrozen) return;
      for (const message of JSON.parse(String(data)) as Record<string, Message>[]) {
        for (const [name, body] of Object.entries(message)) this.#answer(socket, name, body);
      }
    });
  }

  #answer(socket: WebSocket, name: string, body: Message): void {
    const { Id } = body;
    switch (name) {
      case 'RequestServerInfo':
        this.clientName = body.ClientName;
        reply(socket, {
          ServerInfo: { Id, ServerName: 'Fake Intiface', MaxPingTime: 0, ProtocolVersionMajor: 4, ProtocolVersionMinor: 0 },
        });
        return;
      case 'RequestDeviceList':
        reply(socket, { DeviceList: { Id, ...this.#deviceList() } });
        return;
      case 'OutputCmd': {
        const [output, { Value }] = Object.entries(body.Command!)[0]!;
        this.received.push({ type: 'output', device: body.DeviceIndex!, output, value: Value });
        this.speeds.set(`${body.DeviceIndex}/${body.FeatureIndex}`, Value);
        break;
      }
      case 'StopCmd':
        this.speeds.clear();
        this.received.push({ type: 'stop' });
        break;
      case 'StartScanning':
        this.scans += 1;
        break;
    }
    reply(socket, { Ok: { Id } });
  }

  #deviceList() {
    const entries = Object.entries(this.devices).map(([index, { name, outputs }]) => [
      index,
      {
        DeviceIndex: Number(index),
        DeviceName: name,
        DeviceMessageTimingGap: 0,
        DeviceFeatures: Object.fromEntries(
          Object.entries(outputs).map(([output, max], feature) => [
            feature,
            // Rotation can run backwards, so its range starts below zero.
            { FeatureIndex: feature, FeatureDescriptor: '', Input: {}, Output: { [output]: { Value: [output === 'Rotate' ? -max : 0, max] } } },
          ]),
        ),
      },
    ]);
    return { Devices: Object.fromEntries(entries) };
  }
}

interface Message {
  Id: number;
  ClientName?: string;
  DeviceIndex?: number;
  FeatureIndex?: number;
  Command?: Record<string, { Value: number }>;
}

function reply(socket: WebSocket, message: object): void {
  socket.send(JSON.stringify([message]));
}
