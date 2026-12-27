import { execFile } from 'node:child_process';
import { generateKeyPairSync, verify } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { inspectDeveloperToken } from '@shared/developer-token';
import { expect, test } from 'vitest';
import { createDeveloperToken, setEnvValue } from '../../../scripts/generate-token.mjs';
import { tempDir } from '../../support/temp-dir';

const SCRIPT = resolve('scripts/generate-token.mjs');
const NOW = Date.UTC(2026, 11, 27);
const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});
const options = { teamId: 'TEAM123456', keyId: 'KEY1234567', privateKey, days: 180, now: NOW };

test('makes a signed token that follows Apple’s rules', () => {
  const token = createDeveloperToken(options);
  expect(inspectDeveloperToken(token, NOW)).toMatchObject({
    status: 'valid',
    teamId: 'TEAM123456',
    keyId: 'KEY1234567',
    expiresAt: NOW + 180 * 86_400_000,
  });
  const [header, claims, signature] = token.split('.') as [string, string, string];
  const bytes = Buffer.from(signature, 'base64url');
  expect(bytes).toHaveLength(64);
  const signed = Buffer.from(`${header}.${claims}`);
  expect(verify('sha256', signed, { key: publicKey, dsaEncoding: 'ieee-p1363' }, bytes)).toBe(true);
});

test.each([0, -1, 183, Number.NaN])('refuses a lifetime of %s days', (days) => {
  expect(() => createDeveloperToken({ ...options, days })).toThrow('APPLE_TOKEN_TTL_DAYS must be between 1 and 182');
});

test('refuses keys that are not from Apple', () => {
  const rsa = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  for (const key of [rsa.privateKey, publicKey, 'nonsense']) {
    expect(() => createDeveloperToken({ ...options, privateKey: key })).toThrow('not an Apple private key');
  }
});

test('changes one value of a .env file and nothing else', () => {
  expect(setEnvValue('# note\r\nA=1\r\nTOKEN=old\r\nB=2\r\n', 'TOKEN', "a$&b$'c")).toBe(
    "# note\r\nA=1\r\nTOKEN=a$&b$'c\r\nB=2\r\n",
  );
  expect(setEnvValue('A=1', 'TOKEN', 'new')).toBe('A=1\nTOKEN=new\n');
  expect(setEnvValue('# TOKEN=example\n', 'TOKEN', 'new')).toBe('# TOKEN=example\nTOKEN=new\n');
});

async function run(cwd: string, ...args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('APPLE_')));
  try {
    return { code: 0, ...(await promisify(execFile)(process.execPath, [SCRIPT, ...args], { cwd, env })) };
  } catch (error) {
    return error as { code: number; stdout: string; stderr: string };
  }
}

test('reads .env, and prints the token or saves it there', async () => {
  const dir = await tempDir();
  await writeFile(join(dir, 'AuthKey.p8'), privateKey);
  const env = 'APPLE_DEVELOPER_TOKEN=\nAPPLE_TEAM_ID=TEAM123456\nAPPLE_KEY_ID=KEY1234567\nAPPLE_PRIVATE_KEY_PATH=./AuthKey.p8\n';
  await writeFile(join(dir, '.env'), env);

  const printed = await run(dir);
  expect(printed.code).toBe(0);
  expect(inspectDeveloperToken(printed.stdout.trim(), Date.now()).status).toBe('valid');
  expect(await readFile(join(dir, '.env'), 'utf8')).toBe(env);

  const saved = await run(dir, '--write');
  expect(saved.code).toBe(0);
  const written = await readFile(join(dir, '.env'), 'utf8');
  const token = /^APPLE_DEVELOPER_TOKEN=(.+)$/m.exec(written)![1]!;
  expect(inspectDeveloperToken(token, Date.now()).status).toBe('valid');
  expect(written.replace(token, '')).toBe(env);
  expect(saved.stdout + saved.stderr).not.toContain(token);
});

test('says everything that is missing, without a stack trace', async () => {
  const dir = await tempDir();
  await writeFile(join(dir, '.env'), 'APPLE_KEY_ID=KEY1234567\n');
  const { code, stderr } = await run(dir);
  expect(code).toBe(1);
  expect(stderr).toContain('APPLE_TEAM_ID');
  expect(stderr).toContain('APPLE_PRIVATE_KEY_PATH');
  expect(stderr).not.toContain('APPLE_KEY_ID');
  expect(stderr).not.toContain('    at ');
});
