import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { prepareDrm } from '../../../src/main/drm';

const WIDEVINE = 'oimompecagnajdejgnnjijobebaeigek';

describe('prepareDrm', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('waits for the download and reports the version', async () => {
    let finish = () => {};
    const status: Record<string, { version?: string }> = {};
    const result = prepareDrm({
      whenReady: () => new Promise<void>((resolve) => (finish = resolve)),
      status: () => status,
    });
    status[WIDEVINE] = { version: '4.10.3112.0' };
    finish();
    expect(await result).toEqual({ state: 'ready', version: '4.10.3112.0' });
  });

  it('notices when nothing was installed, although the updater reports no problem', async () => {
    const result = await prepareDrm({ whenReady: async () => [], status: () => ({}) });
    expect(result).toMatchObject({ state: 'unavailable', reason: expect.stringContaining('Widevine') });
  });

  it('explains a failed download', async () => {
    const result = await prepareDrm({ whenReady: () => Promise.reject(new Error('offline')), status: () => ({}) });
    expect(result).toMatchObject({ state: 'unavailable', reason: expect.stringContaining('connection') });
  });

  it('uses an older version if looking for an update fails', async () => {
    const result = await prepareDrm({
      whenReady: () => Promise.reject(new Error('offline')),
      status: () => ({ [WIDEVINE]: { version: '4.10.2934.0' } }),
    });
    expect(result).toEqual({ state: 'ready', version: '4.10.2934.0' });
  });

  it('does not keep the app from starting for longer than 45 seconds', async () => {
    const result = prepareDrm({ whenReady: () => new Promise(() => {}), status: () => ({}) });
    await vi.advanceTimersByTimeAsync(45_000);
    expect(await result).toMatchObject({ state: 'unavailable' });
  });

  it('says what to do with an Electron that has no Widevine at all', async () => {
    expect(await prepareDrm(undefined)).toMatchObject({
      state: 'unavailable',
      reason: expect.stringContaining('npm install'),
    });
  });
});
