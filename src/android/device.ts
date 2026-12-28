import type { Host } from './host';

/** What the code that runs in Node.js on a PC uses on a phone. */
export interface Device {
  host: Host;
  /** Reads a part of a file, up to but not including `end`. */
  readFile(path: string, start: number, end: number): Promise<ArrayBuffer>;
}

let connected: Device | undefined;

export function connectDevice(device: Device): void {
  connected = device;
}

export function device(): Device {
  if (!connected) throw new Error('Nothing can be read before the page is connected to the Android app.');
  return connected;
}
