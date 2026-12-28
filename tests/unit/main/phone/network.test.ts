import type { NetworkInterfaceInfo } from 'node:os';
import { expect, test } from 'vitest';
import { homeAddresses, isHomeAddress, isOwnHost } from '../../../../src/main/phone/network';

test.each(['192.168.1.5', '10.0.0.2', '172.16.0.1', '172.31.255.1', '127.0.0.1', '::1', '::ffff:192.168.1.5'])(
  'accepts a home or loopback address %s',
  (address) => expect(isHomeAddress(address)).toBe(true),
);

test.each(['172.15.0.1', '172.32.0.1', '8.8.8.8', '100.64.0.1', '2001:db8::1', '::ffff:8.8.8.8', '10.0.0.256', '10.1', '', undefined])(
  'refuses a public or invalid address %s',
  (address) => expect(isHomeAddress(address)).toBe(false),
);

const net = (address: string, internal = false): NetworkInterfaceInfo => ({
  address, internal, mac: '', cidr: null, netmask: '',
  ...(address.includes(':') ? { family: 'IPv6', scopeid: 0 } : { family: 'IPv4' }),
});

test('lists only local IPv4 interfaces and prefers 192.168 over other addresses', () => {
  expect(homeAddresses({
    loopback: [net('127.0.0.1', true), net('::1', true)],
    ethernet: [net('10.0.0.2'), net('8.8.8.8'), net('::ffff:192.168.1.8')],
    wifi: [net('192.168.1.5'), net('10.0.0.9', true)],
    missing: undefined,
  })).toEqual(['192.168.1.5', '10.0.0.2']);
});

test.each(['vEthernet (WSL (Hyper-V firewall))', 'VirtualBox Host-Only Network', 'VMware Network Adapter VMnet8'])(
  'offers the address of %s last, because a phone cannot reach it',
  (virtual) => expect(homeAddresses({ [virtual]: [net('192.168.240.1')], Ethernet: [net('10.0.0.143')] }))
    .toEqual(['10.0.0.143', '192.168.240.1']),
);

test('requires a literal host on this PC and the listening port', () => {
  const accepts = (host?: string) => isOwnHost(host, ['192.168.1.5'], 47800);
  expect(accepts('192.168.1.5:47800')).toBe(true);
  for (const host of ['evil.example:47800', '192.168.1.5:80', '192.168.1.5', '192.168.1.6:47800', undefined]) {
    expect(accepts(host)).toBe(false);
  }
});
