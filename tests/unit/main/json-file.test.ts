import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { JsonFile } from '../../../src/main/storage/json-file';
import { tempDir } from '../../support/temp-dir';

const schema = z.object({ count: z.number() });

async function open() {
  const dir = await tempDir();
  const path = join(dir, 'data.json');
  return { dir, path, file: new JsonFile(path, { schema, fallback: () => ({ count: 0 }) }) };
}

describe('JsonFile', () => {
  test('returns the fallback when the file does not exist yet', async () => {
    const { file } = await open();
    expect(await file.read()).toEqual({ count: 0 });
  });

  test('reads back what was written and leaves no temporary files', async () => {
    const { dir, file } = await open();
    await file.write({ count: 7 });
    expect(await file.read()).toEqual({ count: 7 });
    expect(await readdir(dir)).toEqual(['data.json']);
  });

  test('ends with the newest value when writes overlap', async () => {
    const { path, file } = await open();
    await Promise.all([1, 2, 3, 4, 5].map((count) => file.write({ count })));
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ count: 5 });
  });

  test('still writes the newest value when an older one could not be written', async () => {
    const { path, file } = await open();
    const broken = file.write({ count: 1n as never });
    const newest = file.write({ count: 2 });
    await Promise.all([broken, newest]);
    expect(JSON.parse(await readFile(path, 'utf8'))).toEqual({ count: 2 });
    await expect(file.write({ count: 3n as never })).rejects.toThrow();
  });

  test.each([
    ['cut off half-way', '{"count": 1'],
    ['the wrong shape', '{"count": "many"}'],
    ['empty', ''],
  ])('keeps a copy of a file that is %s, then starts fresh', async (_name, contents) => {
    const { dir, path, file } = await open();
    await writeFile(path, contents);

    expect(await file.read()).toEqual({ count: 0 });

    const [kept] = await readdir(dir);
    expect(kept).toMatch(/^data\.damaged-.+\.json$/);
    expect(await readFile(join(dir, kept!), 'utf8')).toBe(contents);
  });

  test('reports a file it is not able to read instead of treating it as empty', async () => {
    const dir = await tempDir();
    const file = new JsonFile(dir, { schema, fallback: () => ({ count: 0 }) });
    await expect(file.read()).rejects.toThrow();
  });
});
