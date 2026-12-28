import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Pairing } from '../../../../src/main/phone/pairing';
import { JsonFile } from '../../../../src/main/storage/json-file';
import { tempDir } from '../../../support/temp-dir';

let pairing: Pairing;
let path: string;
const changed = vi.fn();

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  path = join(await tempDir(), 'phones.json');
  changed.mockClear();
  pairing = await Pairing.open(path, changed);
});
afterEach(() => {
  vi.useRealTimers();
});

test('a short, unambiguous code works once, even for simultaneous requests', async () => {
  const { text, expiresAt } = pairing.code();
  expect(expiresAt).toBe(Date.now() + 300_000);
  expect(text).toMatch(/^[A-HJKM-NP-Z2-9]{8}$/);
  const typed = ' ' + text.toLowerCase().split('').join(' ') + ' ';
  const [first, second] = await Promise.all([pairing.pair(typed, 'iPhone'), pairing.pair(text, 'Android')]);
  expect(first).toBeTruthy();
  expect(second).toBeNull();
  expect(pairing.code().text).not.toBe(text);
  expect(changed).toHaveBeenCalled();
  expect(pairing.phones).toHaveLength(1);
});

test('refuses expired codes and manually replaced codes', async () => {
  const old = pairing.code();
  vi.setSystemTime(old.expiresAt);
  expect(await pairing.pair(old.text, '')).toBeNull();
  const renewed = pairing.code();
  expect(renewed.text).not.toBe(old.text);
  pairing.newCode();
  expect(changed).toHaveBeenCalled();
  expect(await pairing.pair(renewed.text, '')).toBeNull();
});

test('replaces the code on the fifth wrong try', async () => {
  const code = pairing.code().text;
  for (let i = 0; i < 5; i++) {
    expect(pairing.code().text).toBe(code);
    expect(await pairing.pair('00000000', '')).toBeNull();
  }
  expect(changed).toHaveBeenCalled();
  expect(pairing.code().text).not.toBe(code);
  expect(await pairing.pair(code, '')).toBeNull();
});

test('a failed removal write still blocks the phone and lets the listener retry', async () => {
  const key = await pairing.pair(pairing.code().text, 'iPhone');
  const id = pairing.check(key!)!;
  const write = vi.spyOn(JsonFile.prototype, 'write').mockRejectedValueOnce(new Error('Disk full'));
  try {
    await expect(pairing.remove(id)).rejects.toThrow(/try again/i);
    expect(pairing.check(key!)).toBeNull();
    expect(pairing.phones.map(phone => phone.id)).toContain(id);
    await pairing.remove(id);
    expect(pairing.phones).toHaveLength(0);
    expect((await Pairing.open(path)).check(key!)).toBeNull();
  } finally {
    write.mockRestore();
  }
});

test.each([['Mozilla (iPhone)', 'iPhone'], ['Linux Android 13', 'Android phone'], ['Some other browser', 'Phone']])(
  'saves only the digest and a broad device name for %s', async (agent, name) => {
    const key = (await pairing.pair(pairing.code().text, agent))!;
    const digest = createHash('sha256').update(key).digest('hex');
    const saved = await readFile(path, 'utf8');
    expect(saved).toContain(digest);
    expect(saved).not.toContain(key);
    expect(saved).not.toContain(agent);
    const opened = await Pairing.open(path);
    expect(opened.check(undefined)).toBeNull();
    expect(opened.check(digest)).toBeNull();
    const id = opened.check(key)!;
    expect(id).toBeTruthy();
    const now = new Date().toISOString();
    expect(opened.phones).toEqual([{ id, name, pairedAt: now, lastSeenAt: now }]);
    vi.setSystemTime(Date.now() + 120_000);
    expect(opened.check(key)).toBe(id);
    await opened.settled();
    expect((await Pairing.open(path)).phones[0]?.lastSeenAt).toBe(new Date().toISOString());
    const removing = opened.remove(id);
    expect(opened.check(key)).toBeNull();
    await removing;
    expect((await Pairing.open(path)).check(key)).toBeNull();
  },
);
