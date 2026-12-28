import { isIPv4 } from 'node:net';
import type { networkInterfaces } from 'node:os';

/** Trust only the socket address. A router or proxy cannot supply it in a header. */
export function isHomeAddress(address: string | undefined): boolean {
  if (!address) return false;
  if (address === '::1') return true;
  const ip = address.replace(/^::ffff:/i, '');
  return isIPv4(ip) && /^(?:127|10|192\.168|172\.(?:1[6-9]|2[0-9]|3[01]))\./.test(ip);
}

/** Networks between this PC and programs on it, such as WSL. Phones are not on them. */
const VIRTUAL = /^vEthernet|VirtualBox|VMware/i;

function rank({ name, address }: { name: string; address: string }): number {
  return (VIRTUAL.test(name) ? 2 : 0) + (address.startsWith('192.168.') ? 0 : 1);
}

/** The address a phone most likely reaches comes first, because the QR code uses it. */
export function homeAddresses(interfaces: ReturnType<typeof networkInterfaces>): string[] {
  return Object.entries(interfaces)
    .flatMap(([name, entries = []]) => entries.map((entry) => ({ ...entry, name })))
    .filter(({ family, internal, address }) => family === 'IPv4' && !internal && isHomeAddress(address))
    .sort((a, b) => rank(a) - rank(b))
    .map(({ address }) => address);
}

/** A website pointing its domain name at the PC must never get the phone page. */
export function isOwnHost(host: string | undefined, addresses: string[], port: number): boolean {
  return addresses.some((address) => isIPv4(address) && host === `${address}:${port}`);
}
