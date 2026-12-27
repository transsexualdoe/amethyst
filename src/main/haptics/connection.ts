import type { HapticDevice } from '@shared/haptics';
import {
  ButtplugClient,
  type ButtplugClientDevice,
  ButtplugNodeWebsocketClientConnector,
  DeviceOutputCommand,
  OutputType,
} from 'buttplug';
import { Motor } from './motor';

export interface DeviceConnection {
  readonly devices: HapticDevice[];
  /** Sets the speed of every motor, from 0 to 1. */
  run(level: number): void;
  /** Stops everything. Fails when the server does not confirm it in time. */
  stop(): Promise<void>;
  scan(): Promise<void>;
  /** Hangs up at once. `onClose` is not called for this. */
  close(): void;
}

export interface IntifaceOptions {
  url: string;
  answerLimitMs: number;
  onDevices: () => void;
  /** Called once if the connection is lost. */
  onClose: () => void;
}

/**
 * Motors that simply run at a speed. Other outputs squeeze, heat, spray or
 * move to a position, where “a little of it” is not a safe idea.
 */
const MOTORS = [OutputType.Vibrate, OutputType.Rotate, OutputType.Oscillate];

/** Adds two things the library leaves out, which would crash the app or leave a connection open. */
class SafeConnector extends ButtplugNodeWebsocketClientConnector {
  #isAbandoned = false;

  /** Hangs up, also when the connection has yet to open. */
  abandon(): void {
    this.#isAbandoned = true;
    void this.disconnect();
  }

  /** Runs as soon as the connection is open. */
  override initialize = async (): Promise<void> => {
    if (this.#isAbandoned) {
      void this.disconnect();
      throw new Error('Nobody is waiting for this connection any more.');
    }
    // oxlint-disable-next-line no-underscore-dangle -- the library named it so
    this._ws?.addEventListener('error', () => {
      // “close” always follows and is where this is handled.
    });
  };
}

/** Connects to Intiface Central, which talks to the devices. */
export async function connectToIntiface(options: IntifaceOptions): Promise<DeviceConnection> {
  const { url, answerLimitMs, onDevices, onClose } = options;
  const client = new ButtplugClient('Amethyst');
  const connector = new SafeConnector(url);
  const motors = new Map<number, Motor[]>();
  /** The library waits forever for answers that were lost with the connection. */
  const inTime = <T>(work: Promise<T>): Promise<T> => {
    let timer: NodeJS.Timeout | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Intiface did not answer.')), answerLimitMs);
    });
    return Promise.race([work, limit]).finally(() => clearTimeout(timer));
  };

  let isOpen = true;
  let isReady = false;
  const release = (): boolean => {
    if (!isOpen) return false;
    isOpen = false;
    connector.abandon();
    return true;
  };

  const list = () => (client.connected ? [...client.devices.values()] : []);
  client.on('deviceadded', (device: ButtplugClientDevice) => {
    motors.set(device.index, motorsOf(device, inTime));
    if (isReady) onDevices();
  });
  client.on('deviceremoved', (device: ButtplugClientDevice) => {
    motors.delete(device.index);
    if (isReady) onDevices();
  });
  client.on('disconnect', () => {
    if (release() && isReady) onClose();
  });

  try {
    await inTime(client.connect(connector));
  } catch (error) {
    release();
    throw error;
  }
  if (!isOpen) throw new Error('Intiface hung up while connecting.');
  isReady = true;

  return {
    get devices() {
      return list().map((device) => ({
        index: device.index,
        name: device.displayName || device.name,
        isSupported: (motors.get(device.index)?.length ?? 0) > 0,
      }));
    },
    run(level) {
      for (const motor of [...motors.values()].flat()) motor.run(level);
    },
    async stop() {
      for (const motor of [...motors.values()].flat()) motor.reset();
      await inTime(client.stopAllDevices());
    },
    scan: () => inTime(client.startScanning()),
    close: () => void release(),
  };
}

function motorsOf(device: ButtplugClientDevice, inTime: <T>(work: Promise<T>) => Promise<T>): Motor[] {
  return [...device.features.values()].flatMap((feature) =>
    MOTORS.flatMap((type) => {
      const max = feature.output(type)?.valueRange[1];
      if (!max || max <= 0) return [];
      // The value is worked out here, because the library rounds shares up and counts from the lowest value.
      const write = (value: number) => inTime(feature.runOutput(DeviceOutputCommand.createValue(type, value)));
      return [new Motor({ max, gapMs: device.messageTimingGap, write })];
    }),
  );
}
