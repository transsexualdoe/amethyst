import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { answerPluginRequest } from '../../../../src/main/plugins/protocol';
import { tempDir } from '../../../support/temp-dir';

test('sends the files of running plugins only, and wraps their code in a function', async () => {
  const folder = join(await tempDir(), 'hello');
  await mkdir(folder);
  await writeFile(join(folder, 'main.js'), 'const { a } = require("amethyst"); module.exports = a; // end');
  await writeFile(join(folder, 'styles.css'), 'p {}');
  const get = (url: string, method = 'GET') =>
    answerPluginRequest(new Request(url, { method }), {
      find: (id) => (id === 'hello' ? folder : null),
      origin: 'http://amethyst.localhost',
    });

  const code = await get('amethyst-plugin://hello/main.js?v=1');
  expect(code.headers.get('Content-Type')).toContain('text/javascript');
  expect(code.headers.get('Access-Control-Allow-Origin')).toBe('http://amethyst.localhost');
  const url = `data:text/javascript,${encodeURIComponent(await code.text())}`;
  const { default: run } = (await import(/* @vite-ignore */ url)) as {
    default: (module: { exports: unknown }, exports: unknown, require: (name: string) => unknown) => void;
  };
  const module = { exports: {} as unknown };
  run(module, module.exports, (name) => ({ a: name }));
  expect(module.exports).toBe('amethyst');

  const styles = await get('amethyst-plugin://hello/styles.css');
  expect(styles.headers.get('Content-Type')).toContain('text/css');
  expect(await styles.text()).toBe('p {}');

  expect((await get('amethyst-plugin://other/main.js')).status).toBe(404);
  expect((await get('amethyst-plugin://hello/missing.js')).status).toBe(404);
  expect((await get('amethyst-plugin://hello/..%2f..%2fsecret')).status).toBe(404);
  expect((await get('amethyst-plugin://hello/main.js', 'POST')).status).toBe(405);
});
