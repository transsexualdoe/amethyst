import { randomUUID } from 'node:crypto';
import { access, copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import type { ImportResult, InstalledPlugin, PluginsReport } from '@shared/plugins';
import { z } from 'zod';
import { JsonFile, replaceFile } from '../storage/json-file';
import { DATA_FILE, findRoot, isFile, type PluginPackage, PluginProblem, readManifest, readPackage, STYLES_FILE } from './package';

const stateSchema = z.object({
  isAllowed: z.boolean(),
  /** IDs of the plugins that are switched on. */
  on: z.array(z.string()),
  /** The plugin whose code is being started right now. Still set at the next start, it never finished. */
  starting: z.string().nullable(),
});
type State = z.infer<typeof stateSchema>;

interface PluginsOptions {
  /** Every folder in here is a plugin. */
  folder: string;
  statePath: string;
  appVersion: string;
  isSafeMode: boolean;
  /** Puts a folder where the listener can get it back from. */
  discard: (path: string) => Promise<void>;
}

interface Found extends InstalledPlugin {
  path: string;
}

/** The plugins on this PC: which there are, which are on, and their data. The page runs them. */
export class Plugins {
  readonly #options: PluginsOptions;
  readonly #file: JsonFile<State>;
  #state: State;
  #found: Found[] = [];
  #unreadable: PluginsReport['unreadable'] = [];
  #blamed: string | null = null;

  private constructor(options: PluginsOptions, file: JsonFile<State>, state: State) {
    this.#options = options;
    this.#file = file;
    this.#state = state;
  }

  static async open(options: PluginsOptions): Promise<Plugins> {
    const file = new JsonFile<State>(options.statePath, {
      schema: stateSchema,
      fallback: () => ({ isAllowed: false, on: [], starting: null }),
    });
    const plugins = new Plugins(options, file, await file.read());
    await plugins.scan();
    return plugins;
  }

  get folder(): string {
    return this.#options.folder;
  }

  get report(): PluginsReport {
    return {
      isAllowed: this.#state.isAllowed,
      isSafeMode: this.#options.isSafeMode,
      plugins: this.#found.map(({ path: _path, ...plugin }) => ({ ...plugin, isOn: this.#isOn(plugin.manifest.id) })),
      unreadable: this.#unreadable,
      blamed: this.#blamed,
    };
  }

  /** Called whenever the page starts. A plugin that kept it from getting further last time is switched off. */
  async begin(): Promise<void> {
    const { starting, on } = this.#state;
    this.#blamed = null;
    if (starting === null) return;
    this.#blamed = this.#find(starting)?.manifest.name ?? starting;
    await this.#save({ starting: null, on: on.filter((id) => id !== starting) });
  }

  /** Looks at the folder again, where the listener can put plugins too. */
  async scan(): Promise<void> {
    const { folder, appVersion } = this.#options;
    const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
    const names = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith('.')).map(({ name }) => name);
    const found: Found[] = [];
    const unreadable: PluginsReport['unreadable'] = [];
    for (const name of names.sort()) {
      const path = join(folder, name);
      try {
        const manifest = await readManifest(path);
        const { id, minAppVersion } = manifest;
        if (found.some((other) => other.manifest.id === id)) {
          throw new PluginProblem(`Another folder already holds the plugin “${id}”.`);
        }
        const isTooNew = minAppVersion !== undefined && isNewer(minAppVersion, appVersion);
        found.push({
          manifest,
          path,
          isOn: false,
          hasStyles: await isFile(join(path, STYLES_FILE)),
          ...(isTooNew && { problem: `Needs Amethyst ${minAppVersion} or newer.` }),
        });
      } catch (error) {
        unreadable.push({ folder: name, problem: describe(error) });
      }
    }
    this.#found = found.sort((a, b) => a.manifest.name.localeCompare(b.manifest.name) || (a.manifest.id < b.manifest.id ? -1 : 1));
    this.#unreadable = unreadable;
  }

  async allow(isAllowed: boolean): Promise<void> {
    await this.#save({ isAllowed });
  }

  async turn(id: string, isOn: boolean): Promise<void> {
    const others = this.#state.on.filter((other) => other !== id);
    await this.#save({ on: isOn && this.#find(id) ? [...others, id] : others });
  }

  /** Has to be on disk before the code runs, or a page that hangs would leave no trace. */
  async setStarting(id: string | null): Promise<void> {
    await this.#save({ starting: id });
  }

  /** The folder of a plugin that may run now. */
  running(id: string): string | null {
    const plugin = this.#find(id);
    const mayRun = this.#state.isAllowed && !this.#options.isSafeMode && this.#isOn(id) && !plugin?.problem;
    return plugin && mayRun ? plugin.path : null;
  }

  /** Copies a plugin from a folder or zip. A plugin with the same ID is replaced, but keeps its data. */
  async importFrom(source: string): Promise<ImportResult> {
    try {
      if (await this.#isInside(source)) {
        const { id, name } = await readManifest(source);
        await this.scan();
        return { state: 'imported', id, name, isUpdate: false };
      }
      const plugin = await readPackage(source);
      const { id, name } = plugin.manifest;
      const old = this.#find(id);
      await this.#install(plugin, old?.path);
      await this.scan();
      return { state: 'imported', id, name, isUpdate: old !== undefined };
    } catch (error) {
      if (!(error instanceof PluginProblem)) console.warn('A plugin could not be imported:', error);
      return { state: 'failed', problem: describe(error) };
    }
  }

  async remove(id: string): Promise<void> {
    const plugin = this.#find(id);
    await this.turn(id, false);
    if (plugin) await this.#options.discard(plugin.path);
    await this.scan();
  }

  async loadData(id: string): Promise<string | null> {
    return readFile(join(this.#pathOf(id), DATA_FILE), 'utf8').catch(() => null);
  }

  async saveData(id: string, json: string): Promise<void> {
    JSON.parse(json);
    const path = join(this.#pathOf(id), DATA_FILE);
    const temporary = `${path}.${randomUUID()}.tmp`;
    await writeFile(temporary, json);
    await replaceFile(temporary, path);
  }

  settled(): Promise<void> {
    return this.#file.settled();
  }

  async #install({ manifest, files }: PluginPackage, old: string | undefined): Promise<void> {
    const { folder, discard } = this.#options;
    const target = join(folder, manifest.id);
    if (target !== old && (await access(target).then(() => true, () => false))) {
      throw new PluginProblem(`The plugins folder already has a folder “${manifest.id}” with something else in it.`);
    }
    const fresh = join(folder, `.new-${randomUUID()}`);
    try {
      for (const [name, contents] of files) {
        const path = join(fresh, name);
        await mkdir(dirname(path), { recursive: true });
        await writeFile(path, contents);
      }
      if (old) {
        if (await isFile(join(old, DATA_FILE))) await copyFile(join(old, DATA_FILE), join(fresh, DATA_FILE));
        await discard(old);
      }
      await replaceFile(fresh, target);
    } catch (error) {
      await rm(fresh, { recursive: true, force: true });
      throw error;
    }
  }

  /** Whether the listener picked something that is in the folder for plugins already. */
  async #isInside(source: string): Promise<boolean> {
    const way = relative(resolve(this.#options.folder), resolve(source));
    if (way === '' || way.startsWith('..') || way.includes(':')) return false;
    return !way.includes(sep) && (await findRoot(source).catch(() => null)) === source;
  }

  #find(id: string): Found | undefined {
    return this.#found.find(({ manifest }) => manifest.id === id);
  }

  #isOn(id: string): boolean {
    return this.#state.on.includes(id);
  }

  #pathOf(id: string): string {
    const plugin = this.#find(id);
    if (!plugin) throw new Error(`There is no plugin “${id}”.`);
    return plugin.path;
  }

  async #save(change: Partial<State>): Promise<void> {
    this.#state = { ...this.#state, ...change };
    await this.#file.write(this.#state);
  }
}

function isNewer(version: string, than: string): boolean {
  const [a, b] = [version, than].map((it) => it.split('.').map((part) => Number.parseInt(part, 10) || 0));
  for (let i = 0; i < 3; i += 1) {
    const difference = (a?.[i] ?? 0) - (b?.[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

function describe(error: unknown): string {
  if (error instanceof PluginProblem) return error.message;
  return `It could not be read or copied (${error instanceof Error ? error.message : String(error)}).`;
}
