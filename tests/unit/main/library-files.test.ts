import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { openLocalPlaylists, PlayCounts, Tempos } from '../../../src/main/storage/library-files';
import { tempDir } from '../../support/temp-dir';

describe('PlayCounts', () => {
  test('adds plays and keeps them across restarts', async () => {
    const dir = await tempDir();
    const counts = await PlayCounts.open(join(dir, 'plays.json'));
    await counts.add('123');
    expect(await counts.add('123')).toBe(2);
    expect(await counts.add('i.abc')).toBe(1);

    const reopened = await PlayCounts.open(join(dir, 'plays.json'));
    expect(reopened.all()).toEqual({ '123': 2, 'i.abc': 1 });
  });

  test('counts correctly for IDs that clash with built-in object names', async () => {
    const counts = await PlayCounts.open(join(await tempDir(), 'plays.json'));
    expect(await counts.add('constructor')).toBe(1);
    expect(await counts.add('__proto__')).toBe(1);
  });
});

describe('Tempos', () => {
  test('saves, replaces and clears the tempo of a song', async () => {
    const path = join(await tempDir(), 'tempos.json');
    const tempos = await Tempos.open(path);
    await tempos.save('123', { bpm: 120, offsetMs: 40 });
    await tempos.save('123', { bpm: 121.5, offsetMs: 10 });
    await tempos.save('456', { bpm: 90, offsetMs: 0 });
    await tempos.save('456', null);
    expect(tempos.all()).toEqual({ '123': { bpm: 121.5, offsetMs: 10 } });
    expect((await Tempos.open(path)).all()).toEqual(tempos.all());
  });
});

describe('openLocalPlaylists', () => {
  test('stores playlists with everything needed to play their songs again', async () => {
    const file = openLocalPlaylists(join(await tempDir(), 'playlists.json'));
    const playlists = [
      {
        id: 'p1',
        name: 'Mix',
        description: '',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
        tracks: [
          {
            id: 'i.1',
            source: 'library' as const,
            catalogId: '99',
            title: 'Song',
            artist: 'Artist',
            album: 'Album',
            durationMs: 1000,
            explicit: true,
            playParams: { id: 'i.1', kind: 'song', isLibrary: true, reporting: true, catalogId: '99' },
            artwork: { url: 'https://is1-ssl.mzstatic.com/{w}x{h}bb.jpg', width: 3000, height: 3000 },
          },
        ],
      },
    ];
    await file.write(playlists);
    expect(await file.read()).toEqual(playlists);
  });
});
