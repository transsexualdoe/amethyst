import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BUILT_IN_DISCORD_ID } from '@shared/discord';
import { DEFAULT_HAPTICS } from '@shared/haptics';
import { describe, expect, test } from 'vitest';
import { SettingsStore, type Cipher } from '../../../src/main/storage/settings-store';
import { tempDir } from '../../support/temp-dir';

const TOKEN = 'eyJhbGciOiJFUzI1NiJ9.eyJpc3MiOiJURUFNIn0.c2ln';

/** Stands in for the operating system's key store: reversible, but not plain text. */
const cipher: Cipher = {
  isAvailable: () => true,
  encrypt: (text) => Buffer.from([...text].reverse().join('')),
  decrypt: (data) => [...data.toString()].reverse().join(''),
};

async function open(options: { dir?: string; environment?: object; cipher?: Cipher } = {}) {
  const dir = options.dir ?? (await tempDir());
  const path = join(dir, 'settings.json');
  const store = await SettingsStore.open({
    path,
    environment: options.environment ?? {},
    cipher: options.cipher ?? cipher,
  });
  return { dir, path, store };
}

describe('SettingsStore', () => {
  test('starts with Discord undecided, third-party lyrics and haptics off, and no token', async () => {
    const { store } = await open();
    expect(store.public).toEqual({
      developerToken: { source: 'none' },
      discord: { enabled: false, isDecided: false, clientId: '1586872049190707253', clientIdSource: 'built-in' },
      lyrics: { useLrclib: false },
      haptics: DEFAULT_HAPTICS,
      webPlayer: { enabled: true },
      phone: { enabled: false },
      files: { lookUp: true },
      appearance: { textSize: 'large' },
    });
    expect(store.public.haptics.enabled).toBe(false);
    expect(store.developerToken).toBeNull();
  });

  test('understands files from before haptics existed, or with only some of its settings', async () => {
    const dir = await tempDir();
    const old = { discord: { enabled: false, clientId: '333' }, lyrics: { useLrclib: true } };
    await writeFile(join(dir, 'settings.json'), JSON.stringify(old));
    const { store } = await open({ dir });
    expect(store.public).toMatchObject({ ...old, haptics: DEFAULT_HAPTICS, webPlayer: { enabled: true } });

    await writeFile(join(dir, 'settings.json'), JSON.stringify({ ...old, haptics: { maxIntensity: 0.2 } }));
    expect((await open({ dir })).store.public.haptics).toEqual({ ...DEFAULT_HAPTICS, maxIntensity: 0.2 });
  });

  test('gives files from older versions large text, and remembers another choice', async () => {
    const dir = await tempDir();
    const old = { discord: { enabled: false }, lyrics: { useLrclib: true } };
    await writeFile(join(dir, 'settings.json'), JSON.stringify(old));
    const { store } = await open({ dir });
    expect(store.public.appearance).toEqual({ textSize: 'large' });

    await store.update({ appearance: { textSize: 'larger' } });
    await store.settled();
    expect((await open({ dir })).store.public.appearance).toEqual({ textSize: 'larger' });
  });

  test('leaves phone access off on upgrade and remembers the choice across restarts', async () => {
    const dir = await tempDir();
    const old = { discord: { enabled: false }, lyrics: { useLrclib: true } };
    await writeFile(join(dir, 'settings.json'), JSON.stringify(old));
    const { store } = await open({ dir });
    expect(store.public.phone.enabled).toBe(false);
    await store.update({ phone: { enabled: true } });
    await store.update({ files: { lookUp: false } });
    const reopened = (await open({ dir })).store;
    expect(reopened.public.phone.enabled).toBe(true);
    await reopened.update({ phone: { enabled: false } });
    expect((await open({ dir })).store.public.phone.enabled).toBe(false);
  });

  test('remembers whether the web player and looking up details are on', async () => {
    const { dir, store } = await open();
    await store.update({ webPlayer: { enabled: false } });
    await store.update({ files: { lookUp: false } });
    expect((await open({ dir })).store.public).toMatchObject({ webPlayer: { enabled: false }, files: { lookUp: false } });
  });

  test('changes one haptics setting and keeps the others', async () => {
    const { dir, store } = await open();
    await store.update({ haptics: { enabled: true } });
    await store.update({ haptics: { mode: 'tap', maxIntensity: 0.3 } });
    expect((await open({ dir })).store.public.haptics).toEqual({
      ...DEFAULT_HAPTICS,
      enabled: true,
      mode: 'tap',
      maxIntensity: 0.3,
    });
  });

  test('keeps the token across restarts but never writes it in plain text', async () => {
    const { dir, path, store } = await open();
    await store.saveDeveloperToken(TOKEN);

    expect(await readFile(path, 'utf8')).not.toContain(TOKEN);
    const reopened = await open({ dir });
    expect(reopened.store.developerToken).toBe(TOKEN);
    expect(reopened.store.public.developerToken.source).toBe('saved');
  });

  test('falls back to the environment only while nothing is saved', async () => {
    const { store } = await open({ environment: { developerToken: 'from-env', discordClientId: '111' } });
    expect(store.developerToken).toBe('from-env');
    expect(store.public).toMatchObject({
      developerToken: { source: 'environment' },
      discord: { clientId: '111', clientIdSource: 'environment' },
    });

    await store.saveDeveloperToken(TOKEN);
    await store.update({ discord: { clientId: '222' } });
    expect(store.developerToken).toBe(TOKEN);
    expect(store.public.discord).toMatchObject({ clientId: '222', clientIdSource: 'saved' });

    await store.saveDeveloperToken(null);
    await store.update({ discord: { clientId: '' } });
    expect(store.developerToken).toBe('from-env');
    expect(store.public.discord.clientId).toBe('111');
  });

  test('uses the built-in Discord ID unless another one was entered', async () => {
    const { dir, store } = await open();
    await store.update({ discord: { clientId: '222' } });
    expect((await open({ dir })).store.public.discord).toMatchObject({ clientId: '222', clientIdSource: 'saved' });

    await store.update({ discord: { clientId: '' } });
    const builtIn = { clientId: BUILT_IN_DISCORD_ID, clientIdSource: 'built-in' };
    expect((await open({ dir })).store.public.discord).toMatchObject(builtIn);

    // Those who pasted the same ID into an older version did not choose another one.
    await store.update({ discord: { clientId: BUILT_IN_DISCORD_ID } });
    expect((await open({ dir })).store.public.discord).toMatchObject(builtIn);
  });

  test('shares nothing on Discord until the listener has decided', async () => {
    const { dir, store } = await open();
    // Neither other settings nor an own ID are a yes, not even after a restart.
    await store.update({ lyrics: { useLrclib: true }, discord: { clientId: '222' } });
    expect((await open({ dir })).store.public.discord).toMatchObject({ enabled: false, isDecided: false });

    await store.update({ discord: { enabled: true } });
    expect((await open({ dir })).store.public.discord).toMatchObject({ enabled: true, isDecided: true });
    await store.update({ discord: { enabled: false } });
    expect((await open({ dir })).store.public.discord).toMatchObject({ enabled: false, isDecided: true });
  });

  test.each([
    ['on by default, but never set up', { enabled: true }, { enabled: false, isDecided: false }],
    ['set up with an ID', { enabled: true, clientId: '333' }, { enabled: true, isDecided: true }],
    ['switched off', { enabled: false }, { enabled: false, isDecided: true }],
  ])('understands an older version where Discord was %s', async (_name, saved, expected) => {
    const dir = await tempDir();
    await writeFile(join(dir, 'settings.json'), JSON.stringify({ discord: saved, lyrics: { useLrclib: false } }));
    expect((await open({ dir })).store.public.discord).toMatchObject(expected);
  });

  test('changes only the settings named in a patch', async () => {
    const { dir, store } = await open();
    await store.update({ discord: { clientId: '333' } });
    await store.update({ discord: { enabled: false } });
    await store.update({ lyrics: { useLrclib: true } });

    const reopened = await open({ dir });
    expect(reopened.store.public).toMatchObject({
      discord: { enabled: false, clientId: '333' },
      lyrics: { useLrclib: true },
    });
  });

  test('treats a token it can no longer decrypt as missing', async () => {
    const { dir, store } = await open();
    await store.saveDeveloperToken(TOKEN);
    const broken: Cipher = {
      ...cipher,
      decrypt: () => {
        throw new Error('profile was copied from another computer');
      },
    };
    const reopened = await open({ dir, cipher: broken });
    expect(reopened.store.developerToken).toBeNull();
    expect(reopened.store.public.developerToken.source).toBe('none');
  });

  test('refuses to save a token when the computer cannot encrypt it', async () => {
    const { path, store } = await open({ cipher: { ...cipher, isAvailable: () => false } });
    await expect(store.saveDeveloperToken(TOKEN)).rejects.toThrow(/secure storage/);
    await expect(readFile(path, 'utf8')).rejects.toThrow();
  });

  test('remembers the window position', async () => {
    const { dir, store } = await open();
    await store.saveWindow({ x: 10, y: 20, width: 1200, height: 800, maximized: true });
    expect((await open({ dir })).store.window).toEqual({ x: 10, y: 20, width: 1200, height: 800, maximized: true });
  });
});
