import { describe, expect, test } from 'vitest';
import { isDiscordRunning } from '../../../src/main/discord/is-running';
import { FakeDiscord, privateSocketPath } from '../../support/fake-discord';

describe('isDiscordRunning', () => {
  test('says yes while something listens where Discord does, and no otherwise', async () => {
    const discord = await FakeDiscord.start();
    try {
      expect(await isDiscordRunning(discord.path)).toBe(true);
    } finally {
      await discord.stop();
    }
    expect(await isDiscordRunning(privateSocketPath())).toBe(false);
  });
});
