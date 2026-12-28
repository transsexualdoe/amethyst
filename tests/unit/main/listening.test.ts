import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { Listening } from '../../../src/main/storage/listening';
import { tempDir } from '../../support/temp-dir';

test('keeps plays and skips across restarts', async () => {
  const path = join(await tempDir(), 'listening.json');
  const listening = await Listening.open(path);
  await listening.addPlay('123', 1_000);
  await listening.addPlay('123', 2_000);
  await listening.addSkip('file:abc');
  expect((await Listening.open(path)).all()).toEqual({
    '123': { plays: [1_000, 2_000], skips: 0 },
    'file:abc': { plays: [], skips: 1 },
  });
});

test('works for IDs that clash with built-in object names', async () => {
  const listening = await Listening.open(join(await tempDir(), 'listening.json'));
  await listening.addSkip('constructor');
  await listening.addSkip('__proto__');
  expect(Object.keys(listening.all())).toEqual(['constructor', '__proto__']);
});

test('starts over when the file is damaged', async () => {
  const path = join(await tempDir(), 'listening.json');
  await writeFile(path, '{"123":{"plays":"yesterday"}}');
  expect((await Listening.open(path)).all()).toEqual({});
});
