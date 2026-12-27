import { describe, expect, test } from 'vitest';
import { cleanDeveloperToken, inspectDeveloperToken } from '@shared/developer-token';

const NOW = Date.UTC(2026, 11, 27);
const seconds = (ms: number) => Math.floor(ms / 1000);
const DAY = 86_400;

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function token(options: { header?: object; claims?: object } = {}): string {
  const header = { alg: 'ES256', kid: 'ABC123DEFG', ...options.header };
  const claims = { iss: 'TEAM123456', iat: seconds(NOW) - DAY, exp: seconds(NOW) + 90 * DAY, ...options.claims };
  return `${encode(header)}.${encode(claims)}.c2lnbmF0dXJl`;
}

describe('cleanDeveloperToken', () => {
  const plain = token();

  test.each([
    ['surrounding spaces and newlines', `\n  ${plain} \r\n`],
    ['double quotes', `"${plain}"`],
    ['a Bearer prefix', `Bearer ${plain}`],
    ['a line copied from .env', `APPLE_DEVELOPER_TOKEN=${plain}`],
    ['line breaks added by a terminal', `${plain.slice(0, 40)}\n${plain.slice(40)}`],
  ])('removes %s', (_name, pasted) => {
    expect(cleanDeveloperToken(pasted)).toBe(plain);
  });
});

describe('inspectDeveloperToken', () => {
  test('accepts a good token and reads who made it and when it ends', () => {
    expect(inspectDeveloperToken(token(), NOW)).toMatchObject({
      status: 'valid',
      usable: true,
      teamId: 'TEAM123456',
      keyId: 'ABC123DEFG',
      expiresAt: NOW + 90 * DAY * 1000,
    });
  });

  test('warns two weeks before a token runs out, but still allows it', () => {
    const report = inspectDeveloperToken(token({ claims: { exp: seconds(NOW) + 10 * DAY } }), NOW);
    expect(report).toMatchObject({ status: 'expiring', usable: true });
    expect(report.message).toContain('10 days');
  });

  test('rejects an expired token and says when it ended', () => {
    const report = inspectDeveloperToken(token({ claims: { exp: seconds(NOW) - DAY } }), NOW);
    expect(report).toMatchObject({ status: 'expired', usable: false });
  });

  test('rejects a lifetime longer than Apple allows', () => {
    const report = inspectDeveloperToken(token({ claims: { exp: seconds(NOW) + 365 * DAY } }), NOW);
    expect(report).toMatchObject({ status: 'too-long', usable: false });
  });

  test('rejects a token signed with another algorithm', () => {
    const report = inspectDeveloperToken(token({ header: { alg: 'HS256' } }), NOW);
    expect(report).toMatchObject({ status: 'wrong-algorithm', usable: false });
  });

  test.each([
    ['no key ID', { header: { kid: undefined } }],
    ['no team ID', { claims: { iss: undefined } }],
    ['no expiry', { claims: { exp: undefined } }],
  ])('rejects a token with %s', (_name, options) => {
    expect(inspectDeveloperToken(token(options), NOW)).toMatchObject({ status: 'incomplete', usable: false });
  });

  test('recognises a pasted private key and points to the token script', () => {
    const report = inspectDeveloperToken('-----BEGIN PRIVATE KEY-----MIGTAgEAMBMGByqGSM49', NOW);
    expect(report).toMatchObject({ status: 'private-key', usable: false });
    expect(report.message).toContain('npm run token');
  });

  test.each(['', 'hello', 'a.b.c', 'a.b'])('calls %j malformed instead of throwing', (input) => {
    expect(inspectDeveloperToken(input, NOW)).toMatchObject({ status: 'malformed', usable: false });
  });

  test('rejects a token locked to another web origin', () => {
    const locked = token({ claims: { origin: ['https://example.com'] } });
    expect(inspectDeveloperToken(locked, NOW, 'http://amethyst.localhost')).toMatchObject({
      status: 'wrong-origin',
      usable: false,
    });
    expect(inspectDeveloperToken(locked, NOW, 'https://example.com')).toMatchObject({ usable: true });
  });
});
