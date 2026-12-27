import { access, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { Plugins } from '../../../../src/main/plugins/plugins';
import { tempDir } from '../../../support/temp-dir';

const MANIFEST = { id: 'hello', name: 'Hello', version: '1.0.0', description: 'Says hello.', author: 'Robin' };
const MAIN = 'module.exports = class {};';

async function put(folder: string, files: Record<string, string>): Promise<string> {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(folder, name)), { recursive: true });
    await writeFile(join(folder, name), text);
  }
  return folder;
}

const plugin = (manifest: object = {}, files: Record<string, string> = {}) => ({
  'manifest.json': JSON.stringify({ ...MANIFEST, ...manifest }),
  'main.js': MAIN,
  ...files,
});

async function putZip(path: string, files: Record<string, string>): Promise<string> {
  await writeFile(path, zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))));
  return path;
}

async function open(options: { dir?: string; isSafeMode?: boolean } = {}) {
  const dir = options.dir ?? (await tempDir());
  const discarded: string[] = [];
  const plugins = await Plugins.open({
    folder: join(dir, 'plugins'),
    statePath: join(dir, 'plugins.json'),
    appVersion: '1.0.1',
    isSafeMode: options.isSafeMode ?? false,
    discard: async (path) => {
      discarded.push(path);
      await rm(path, { recursive: true });
    },
  });
  return { dir, folder: join(dir, 'plugins'), plugins, discarded };
}

const exists = (path: string) => access(path).then(() => true, () => false);

describe('Plugins', () => {
  test('is off, and empty, until the listener wants plugins', async () => {
    const { plugins } = await open();
    expect(plugins.report).toEqual({ isAllowed: false, isSafeMode: false, plugins: [], unreadable: [], blamed: null });
  });

  test('imports a folder, switched off, and leaves out what is not part of the plugin', async () => {
    const { dir, folder, plugins } = await open();
    const source = await put(join(dir, 'source'), plugin({}, {
      'styles.css': 'p {}',
      'images/a.svg': '<svg/>',
      'node_modules/x/index.js': '',
      '.git/config': '',
      'data.json': '{"theirs":true}',
    }));
    expect(await plugins.importFrom(source)).toEqual({ state: 'imported', id: 'hello', name: 'Hello', isUpdate: false });
    expect(plugins.report.plugins).toEqual([{ manifest: MANIFEST, isOn: false, hasStyles: true }]);
    expect((await readdir(folder, { recursive: true })).sort()).toEqual(
      ['hello', 'hello/images', 'hello/images/a.svg', 'hello/main.js', 'hello/manifest.json', 'hello/styles.css'].map((path) =>
        join(path),
      ),
    );
  });

  test('imports a zip, also one from GitHub with a folder around everything', async () => {
    const { dir, plugins } = await open();
    const files = Object.fromEntries(Object.entries(plugin()).map(([name, text]) => [`hello-main/${name}`, text]));
    const zip = await putZip(join(dir, 'hello.zip'), { ...files, 'hello-main/node_modules/y/manifest.json': '{}' });
    expect(await plugins.importFrom(zip)).toMatchObject({ state: 'imported', id: 'hello' });
    expect(await exists(join(dir, 'plugins/hello/main.js'))).toBe(true);
  });

  test('never writes outside of its own folder', async () => {
    const { dir, plugins } = await open();
    const zip = await putZip(join(dir, 'evil.zip'), plugin({}, { '../../evil.js': 'x', 'a/../../b.js': 'x' }));
    expect(await plugins.importFrom(zip)).toMatchObject({ state: 'failed' });
    expect(await exists(join(dir, 'evil.js'))).toBe(false);
    expect(plugins.report.plugins).toEqual([]);
    expect(await plugins.importFrom(await put(join(dir, 'up'), plugin({ id: '../up' })))).toMatchObject({ state: 'failed' });
  });

  test.each([
    ['nothing in it', {}, /manifest\.json/],
    ['a damaged manifest', { 'manifest.json': '{', 'main.js': MAIN }, /manifest\.json/],
    ['an incomplete manifest', { 'manifest.json': '{"id":"hello"}', 'main.js': MAIN }, /name/],
    ['no code', { 'manifest.json': JSON.stringify(MANIFEST) }, /main\.js/],
  ])('explains what is wrong with %s', async (name, files, problem) => {
    const { dir, plugins } = await open();
    const source = join(dir, 'source');
    await mkdir(source);
    const result = await plugins.importFrom(await put(source, files as Record<string, string>));
    expect(result, name).toMatchObject({ state: 'failed', problem: expect.stringMatching(problem) });
  });

  test('refuses a file that is no zip', async () => {
    const { dir, plugins } = await open();
    await put(dir, { 'song.zip': 'not a zip' });
    expect(await plugins.importFrom(join(dir, 'song.zip'))).toMatchObject({ state: 'failed' });
  });

  test('updates a plugin, and keeps its data and whether it is on', async () => {
    const { dir, plugins, discarded, folder } = await open();
    await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    await plugins.allow(true);
    await plugins.turn('hello', true);
    await plugins.saveData('hello', '{"count":3}');
    const result = await plugins.importFrom(await put(join(dir, 'two'), plugin({ version: '2.0.0' })));
    expect(result).toMatchObject({ state: 'imported', isUpdate: true });
    expect(plugins.report.plugins).toMatchObject([{ manifest: { version: '2.0.0' }, isOn: true }]);
    expect(await plugins.loadData('hello')).toBe('{"count":3}');
    expect(discarded).toEqual([join(folder, 'hello')]);
  });

  test('takes a plugin from its own folder as it is', async () => {
    const { plugins, folder, discarded } = await open();
    await put(join(folder, 'my-work'), plugin());
    expect(await plugins.importFrom(join(folder, 'my-work'))).toMatchObject({ state: 'imported', id: 'hello' });
    expect(await readdir(folder)).toEqual(['my-work']);
    expect(discarded).toEqual([]);
  });

  test('leaves another folder with the same name alone', async () => {
    const { dir, plugins, folder } = await open();
    await put(join(folder, 'hello'), { 'notes.txt': 'mine' });
    const result = await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    expect(result).toMatchObject({ state: 'failed', problem: expect.stringContaining('hello') });
    expect(await readdir(folder, { recursive: true })).toEqual(['hello', join('hello', 'notes.txt')]);
  });

  test('finds what the listener put into the folder, and says what it cannot use', async () => {
    const { plugins, folder } = await open();
    await put(join(folder, 'any-name'), plugin());
    await put(join(folder, 'copy'), plugin());
    await put(join(folder, 'broken'), { 'main.js': MAIN });
    await put(join(folder, 'future'), plugin({ id: 'future', minAppVersion: '1.10.0' }));
    await plugins.scan();
    expect(plugins.report.plugins).toMatchObject([
      { manifest: { id: 'future' }, problem: expect.stringContaining('1.10.0') },
      { manifest: { id: 'hello' } },
    ]);
    expect(plugins.report.unreadable.map(({ folder: name }) => name)).toEqual(['broken', 'copy']);
  });

  test('gives out only the files of plugins that may run', async () => {
    const { dir, plugins, folder } = await open();
    await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    expect(plugins.running('hello')).toBeNull();
    await plugins.turn('hello', true);
    expect(plugins.running('hello')).toBeNull();
    await plugins.allow(true);
    expect(plugins.running('hello')).toBe(join(folder, 'hello'));
    expect(plugins.running('other')).toBeNull();
    expect((await open({ dir })).plugins.running('hello')).toBe(join(folder, 'hello'));
    expect((await open({ dir, isSafeMode: true })).plugins.running('hello')).toBeNull();
  });

  test('switches off a plugin that did not let Amethyst finish starting', async () => {
    const { dir, plugins } = await open();
    await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    await plugins.importFrom(await put(join(dir, 'two'), plugin({ id: 'good', name: 'Good' })));
    await plugins.allow(true);
    await plugins.turn('hello', true);
    await plugins.turn('good', true);
    await plugins.setStarting('good');
    await plugins.setStarting(null);
    await plugins.setStarting('hello');

    const { plugins: next } = await open({ dir });
    await next.begin();
    expect(next.report).toMatchObject({ blamed: 'Hello', plugins: [{ isOn: true }, { isOn: false }] });
    const { plugins: later } = await open({ dir });
    await later.begin();
    expect(later.report).toMatchObject({ blamed: null, plugins: [{ isOn: true }, { isOn: false }] });
  });

  test('removes a plugin', async () => {
    const { dir, plugins, discarded, folder } = await open();
    await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    await plugins.turn('hello', true);
    await plugins.remove('hello');
    expect(plugins.report.plugins).toEqual([]);
    expect(discarded).toEqual([join(folder, 'hello')]);
    // Coming back, it has to be switched on again.
    await plugins.importFrom(join(dir, 'one'));
    expect(plugins.report.plugins).toMatchObject([{ isOn: false }]);
  });

  test('keeps the data of a plugin beside it, and none for one that is not there', async () => {
    const { dir, plugins, folder } = await open();
    await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    expect(await plugins.loadData('hello')).toBeNull();
    await plugins.saveData('hello', '{"a":1}');
    expect(await readFile(join(folder, 'hello/data.json'), 'utf8')).toBe('{"a":1}');
    await expect(plugins.saveData('hello', 'not json')).rejects.toThrow();
    await expect(plugins.saveData('gone', '{}')).rejects.toThrow();
  });

  test('copes with a folder that disappeared', async () => {
    const { dir, plugins, folder } = await open();
    await plugins.importFrom(await put(join(dir, 'one'), plugin()));
    await rename(folder, `${folder}-moved`);
    await plugins.scan();
    expect(plugins.report.plugins).toEqual([]);
  });
});
