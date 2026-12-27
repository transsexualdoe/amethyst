import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach } from 'vitest';

const created: string[] = [];

/** Makes a folder that is removed again after the current test. */
export async function tempDir(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'amethyst-test-'));
  created.push(path);
  return path;
}

afterEach(async () => {
  await Promise.all(created.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});
