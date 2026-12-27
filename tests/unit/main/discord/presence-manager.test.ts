import { afterEach, describe, expect, test, vi } from 'vitest';
import type { PlaybackSnapshot, PresenceStatus } from '@shared/presence';
import { connectToDiscord } from '../../../../src/main/discord/connection';
import { PresenceManager } from '../../../../src/main/discord/presence-manager';
import { FakeDiscord, privateSocketPath } from '../../../support/fake-discord';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const until = (check: () => void) => vi.waitFor(check, { timeout: 3_000, interval: 10 });

function song(title: string, overrides: Partial<PlaybackSnapshot> = {}): PlaybackSnapshot {
  return {
    title,
    artist: 'The Paper Lanterns',
    album: 'Tidewater',
    durationMs: 200_000,
    positionMs: 0,
    isPlaying: true,
    capturedAt: Date.now(),
    ...overrides,
  };
}

async function startDiscord(path?: string): Promise<FakeDiscord> {
  const discord = await FakeDiscord.start(path);
  cleanups.push(() => discord.stop().catch(() => {}));
  return discord;
}

function startManager(socketPath: string) {
  const statuses: PresenceStatus[] = [];
  const manager = new PresenceManager({
    connect: (options) => connectToDiscord({ ...options, socketPath }),
    onStatus: (status) => statuses.push(status),
    retryDelaysMs: [30],
  });
  cleanups.push(() => manager.dispose());
  return { manager, statuses, states: () => statuses.map((status) => status.state) };
}

describe('PresenceManager', () => {
  test('connects and shows the song that is playing', async () => {
    const discord = await startDiscord();
    const { manager } = startManager(discord.path);
    manager.publish(song('Glass Harbour'));
    manager.configure({ enabled: true, clientId: '1001' });

    await until(() => expect(discord.current).toMatchObject({ type: 2, details: 'Glass Harbour' }));
    expect(discord.clientIds).toEqual(['1001']);
    expect(manager.status).toEqual({ state: 'connected', user: 'listener' });
  });

  test('follows pausing, and clears when playback stops', async () => {
    const discord = await startDiscord();
    const { manager } = startManager(discord.path);
    manager.configure({ enabled: true, clientId: '1001' });
    await until(() => expect(manager.status.state).toBe('connected'));

    manager.publish(song('Glass Harbour', { isPlaying: false }));
    await until(() => expect(discord.current?.state).toMatch(/^Paused/));
    manager.publish(null);
    await until(() => expect(discord.activities.at(-1)).toBeNull());
  });

  test('waits for Discord to start, without flickering between states', async () => {
    const path = privateSocketPath();
    const { manager, states } = startManager(path);
    manager.publish(song('Glass Harbour'));
    manager.configure({ enabled: true, clientId: '1001' });
    await until(() => expect(manager.status.state).toBe('waiting'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(states()).toEqual(['connecting', 'waiting']);

    const discord = await startDiscord(path);
    await until(() => expect(discord.current?.details).toBe('Glass Harbour'));
    expect(states()).toEqual(['connecting', 'waiting', 'connected']);
  });

  test('notices Discord closing and restores the newest song when it returns', async () => {
    const first = await startDiscord();
    const { manager } = startManager(first.path);
    manager.configure({ enabled: true, clientId: '1001' });
    manager.publish(song('Glass Harbour'));
    await until(() => expect(first.current?.details).toBe('Glass Harbour'));

    await first.stop();
    await until(() => expect(manager.status.state).toBe('waiting'));
    manager.publish(song('Lamplight'));

    const second = await startDiscord(first.path);
    await until(() => expect(second.current?.details).toBe('Lamplight'));
    expect(manager.status.state).toBe('connected');
  });

  test('reports an application ID Discord does not know, and does not keep trying', async () => {
    const discord = await startDiscord();
    discord.invalidClientIds.add('666');
    const { manager } = startManager(discord.path);
    manager.configure({ enabled: true, clientId: '666' });

    await until(() => expect(manager.status).toEqual({ state: 'rejected', reason: 'Invalid Client ID' }));
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(discord.clientIds).toEqual(['666']);

    manager.configure({ enabled: true, clientId: '1001' });
    await until(() => expect(manager.status.state).toBe('connected'));
  });

  test('tries a refused ID again when asked to', async () => {
    const discord = await startDiscord();
    discord.invalidClientIds.add('1001');
    const { manager } = startManager(discord.path);
    manager.configure({ enabled: true, clientId: '1001' });
    await until(() => expect(manager.status.state).toBe('rejected'));

    discord.invalidClientIds.clear();
    manager.reconnect();
    await until(() => expect(manager.status.state).toBe('connected'));
  });

  test('clears the song and hangs up when switched off', async () => {
    const discord = await startDiscord();
    const { manager } = startManager(discord.path);
    manager.publish(song('Glass Harbour'));
    manager.configure({ enabled: true, clientId: '1001' });
    await until(() => expect(discord.current?.details).toBe('Glass Harbour'));

    manager.configure({ enabled: false, clientId: '1001' });
    expect(manager.status).toEqual({ state: 'off' });
    await until(() => expect(discord.connections).toBe(0));
    expect(discord.activities.at(-1)).toBeNull();

    manager.publish(song('Lamplight'));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(discord.clientIds).toEqual(['1001']);
  });

  test('asks for an ID when it has none', async () => {
    const { manager } = startManager(privateSocketPath());
    manager.configure({ enabled: true, clientId: '' });
    expect(manager.status).toEqual({ state: 'needs-id' });
  });

  test('settles on the last choice when switched quickly', async () => {
    const discord = await startDiscord();
    const { manager } = startManager(discord.path);
    manager.configure({ enabled: true, clientId: '1' });
    manager.configure({ enabled: false, clientId: '1' });
    manager.configure({ enabled: true, clientId: '2' });
    await until(() => expect(manager.status.state).toBe('connected'));
    await until(() => expect(discord.connections).toBe(1));
    expect(discord.clientIds.at(-1)).toBe('2');
  });

  test('leaves no timers or sockets behind once disposed', async () => {
    const discord = await startDiscord();
    const { manager } = startManager(discord.path);
    manager.publish(song('Glass Harbour'));
    manager.configure({ enabled: true, clientId: '1001' });
    await until(() => expect(discord.current?.details).toBe('Glass Harbour'));
    await manager.dispose();
    await until(() => expect(discord.connections).toBe(0));
    expect(discord.activities.at(-1)).toBeNull();
  });
});
