import type { AmethystBridge } from '@shared/bridge';
import { type ImportResult, type InstalledPlugin, PLUGINS_SCHEME, type PluginSource, type PluginsReport } from '@shared/plugins';
import type { Track } from '@shared/track';
import { create } from 'zustand';
import type { Route, ToastOptions } from '@/stores/ui';
import { createAppApi, listenTo, type Music } from './app-api';
import { hotkeyProblem } from './hotkeys';
import { createSetting } from './setting';

type Api = typeof import('amethyst');
type Plugin = import('amethyst').Plugin;
type Render = import('amethyst').Render;

/** The code of a plugin, as the app gets it: a function around what is in `main.js`. */
export type PluginCode = (module: { exports: unknown }, exports: unknown, require: (name: string) => unknown) => void;

interface Added {
  /** Unique among all plugins. */
  key: string;
  name: string;
  /** The name of the plugin it is from. */
  plugin: string;
}
export interface PluginCommand extends Added {
  hotkey?: string | undefined;
  run: () => void;
}
export interface PluginPage extends Added {
  render: Render;
}
export interface PluginMenuItem extends Added {
  run: (songs: readonly Track[]) => void;
}

export interface PluginsState extends PluginsReport {
  running: readonly string[];
  /** Why plugins that are on do not run, by ID. */
  failures: Record<string, string>;
  commands: readonly PluginCommand[];
  pages: readonly PluginPage[];
  menuItems: readonly PluginMenuItem[];
  /** What draws the options of a plugin, by its ID. */
  settings: Record<string, Render>;

  /** Starts the plugins that are on. */
  start(): Promise<void>;
  allow(isAllowed: boolean): Promise<void>;
  turn(id: string, isOn: boolean): Promise<void>;
  importFrom(source: PluginSource): Promise<ImportResult>;
  remove(id: string): Promise<void>;
  /** Looks at the folder again, and starts every plugin afresh. */
  reload(): Promise<void>;
  openFolder(): Promise<void>;
  openDevTools(): Promise<void>;
}

interface PluginsOptions extends Music {
  initial: PluginsReport;
  appVersion: string;
  bridge: Pick<
    AmethystBridge,
    | 'allowPlugins'
    | 'turnPlugin'
    | 'importPlugin'
    | 'removePlugin'
    | 'rescanPlugins'
    | 'setStartingPlugin'
    | 'loadPluginData'
    | 'savePluginData'
    | 'openPluginsFolder'
    | 'openDevTools'
    | 'openExternal'
  >;
  toast: (toast: ToastOptions) => void;
  navigate: (route: Route) => void;
  /** Gets the code of a plugin. Tests bring their own. */
  load?: (id: string, version: number) => Promise<PluginCode>;
}

interface Running {
  id: string;
  stop: () => void;
}

/** Runs plugins in the page, and keeps track of what they add to it. */
export function createPluginsStore(options: PluginsOptions) {
  const { initial, bridge, toast, navigate, load = loadCode } = options;
  const app = createAppApi({
    ...options,
    version: options.appVersion,
    openLink: (url) => void bridge.openExternal(url).catch(() => undefined),
  });
  const running = new Map<string, Running>();
  /** Makes the address new each time, because the page keeps code it has loaded once. */
  let version = 0;
  let queue: Promise<unknown> = Promise.resolve();

  /** One change at a time, so that no plugin is started twice. */
  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const result = queue.then(work);
    queue = result.catch(() => undefined);
    return result;
  };

  const store = create<PluginsState>()((_set, get) => ({
    ...initial,
    running: [],
    failures: {},
    commands: [],
    pages: [],
    menuItems: [],
    settings: {},

    start: () => inTurn(follow),
    allow: (isAllowed) => inTurn(async () => show(await bridge.allowPlugins(isAllowed))),
    turn: (id, isOn) => inTurn(async () => show(await bridge.turnPlugin(id, isOn))),
    remove: (id) =>
      inTurn(async () => {
        stop(id);
        await show(await bridge.removePlugin(id));
      }),
    importFrom: (source) =>
      inTurn(async () => {
        const { result, report } = await bridge.importPlugin(source);
        if (result.state === 'imported') stop(result.id);
        await show(report);
        return result;
      }),
    reload: () =>
      inTurn(async () => {
        const report = await bridge.rescanPlugins();
        for (const id of get().running) stop(id);
        store.setState({ failures: {} });
        await show(report);
      }),
    openFolder: () => bridge.openPluginsFolder(),
    openDevTools: () => bridge.openDevTools(),
  }));

  const show = async (report: PluginsReport) => {
    store.setState(report);
    await follow();
  };

  /** Starts and stops plugins until exactly those run that should. */
  async function follow(): Promise<void> {
    const { isAllowed, isSafeMode, plugins } = store.getState();
    const wanted = isAllowed && !isSafeMode ? plugins.filter(({ isOn, problem }) => isOn && !problem) : [];
    const ids = new Set(wanted.map(({ manifest }) => manifest.id));
    for (const id of running.keys()) if (!ids.has(id)) stop(id);
    const failures = Object.entries(store.getState().failures).filter(([id]) => ids.has(id));
    store.setState({ failures: Object.fromEntries(failures) });
    for (const plugin of wanted) {
      const { id } = plugin.manifest;
      if (!running.has(id) && !(id in store.getState().failures)) await run(plugin);
    }
  }

  function stop(id: string): void {
    running.get(id)?.stop();
    running.delete(id);
    const { [id]: _failure, ...failures } = store.getState().failures;
    store.setState({ running: [...running.keys()], failures });
  }

  async function run({ manifest, hasStyles }: InstalledPlugin): Promise<void> {
    const { id, name } = manifest;
    const cleanUps: (() => unknown)[] = [];
    let instance: Plugin | undefined;

    const report = (error: unknown) => {
      console.error(`Plugin “${name}”:`, error);
      toast({ text: `“${name}” had a problem: ${messageOf(error)}`, tone: 'problem' });
    };
    /** Shows errors from the plugin's own functions, also those that come later. */
    const guard =
      <Args extends unknown[]>(work: (...args: Args) => unknown) =>
      (...args: Args): void => {
        try {
          const result = work(...args);
          if (result instanceof Promise) result.catch(report);
        } catch (error) {
          report(error);
        }
      };
    const stopThis = () => {
      if (instance) guard(() => instance?.onunload())();
      for (const cleanUp of cleanUps.splice(0).toReversed()) guard(cleanUp)();
    };
    const mine: Running = { id, stop: stopThis };
    const fail = (error: unknown) => {
      if (running.get(id) === mine) stop(id);
      else stopThis();
      console.error(`Plugin “${name}” could not be started:`, error);
      store.setState({ failures: { ...store.getState().failures, [id]: messageOf(error) } });
      toast({ text: `“${name}” could not be started: ${messageOf(error)}`, tone: 'problem' });
    };

    try {
      await bridge.setStartingPlugin(id);
      version += 1;
      const code = await load(id, version);
      const api = createApi({ id, name, guard, cleanUps, version });
      const module: { exports: unknown } = { exports: {} };
      code(module, module.exports, (wanted) => {
        if (wanted === 'amethyst') return api;
        throw new Error(`“${wanted}” cannot be loaded. Plugins can only require “amethyst”.`);
      });
      const PluginClass = exportedClass(module.exports);
      if (!(PluginClass?.prototype instanceof api.Plugin)) {
        throw new Error('main.js has to export a class that extends Plugin.');
      }
      instance = new PluginClass(app, manifest);
      running.set(id, mine);
      if (hasStyles) cleanUps.push(addStyles(id, version));
      const loaded: unknown = instance.onload();
      if (loaded instanceof Promise) loaded.catch((error: unknown) => running.get(id) === mine && fail(error));
      store.setState({ running: [...running.keys()] });
      // The page got this far, so the plugin did not hang it.
      await new Promise((resolve) => setTimeout(resolve));
    } catch (error) {
      fail(error);
    }
    await bridge.setStartingPlugin(null);
  }

  function createApi(plugin: {
    id: string;
    name: string;
    version: number;
    guard: <Args extends unknown[]>(work: (...args: Args) => unknown) => (...args: Args) => void;
    cleanUps: (() => unknown)[];
  }): Api {
    const { id, name, guard, cleanUps } = plugin;

    /** Adds something to a list in the store until the plugin stops. */
    const add = <List extends 'commands' | 'pages' | 'menuItems'>(list: List, item: PluginsState[List][number]) => {
      const items = () => store.getState()[list] as readonly Added[];
      if (items().some(({ key }) => key === item.key)) throw new Error(`“${item.key}” was added twice.`);
      store.setState({ [list]: [...items(), item] });
      cleanUps.push(() => store.setState({ [list]: items().filter((other) => other !== item) }));
    };
    let entries = 0;

    class Plugin {
      readonly app: import('amethyst').App;
      readonly manifest: import('amethyst').Manifest;

      constructor(theApp: import('amethyst').App, manifest: import('amethyst').Manifest) {
        this.app = theApp;
        this.manifest = manifest;
      }

      onload(): unknown {
        return undefined;
      }

      onunload(): unknown {
        return undefined;
      }

      addCommand(command: import('amethyst').Command): void {
        const problem = command.hotkey && hotkeyProblem(command.hotkey);
        if (problem) throw new Error(problem);
        const { hotkey } = command;
        add('commands', { key: `${id}:${command.id}`, name: command.name, plugin: name, hotkey, run: guard(() => command.run()) });
      }

      addPage(page: import('amethyst').Page): void {
        add('pages', { key: `${id}:${page.id}`, name: page.name, plugin: name, render: guardRender((it) => page.render(it), guard) });
      }

      openPage(pageId: string): void {
        navigate({ view: 'plugin', id: `${id}:${pageId}` });
      }

      addSongMenuItem(entry: import('amethyst').MenuEntry): void {
        entries += 1;
        add('menuItems', { key: `${id}:${entries}`, name: entry.name, plugin: name, run: guard((songs: readonly Track[]) => entry.run(songs)) });
      }

      addSettings(render: Render): void {
        store.setState({ settings: { ...store.getState().settings, [id]: guardRender(render, guard) } });
        cleanUps.push(() => {
          const { [id]: _mine, ...others } = store.getState().settings;
          store.setState({ settings: others });
        });
      }

      on<Name extends keyof import('amethyst').Events>(
        event: Name,
        listener: (value: import('amethyst').Events[Name]) => unknown,
      ): void {
        cleanUps.push(listenTo(options, event, guard(listener)));
      }

      registerDomEvent(target: EventTarget, type: string, listener: (event: Event) => unknown): void {
        const guarded = guard(listener);
        target.addEventListener(type, guarded);
        cleanUps.push(() => target.removeEventListener(type, guarded));
      }

      registerInterval(work: () => unknown, milliseconds: number): void {
        const timer = setInterval(guard(work), milliseconds);
        cleanUps.push(() => clearInterval(timer));
      }

      register(cleanUp: () => unknown): void {
        cleanUps.push(cleanUp);
      }

      fileUrl(path: string): string {
        return `${PLUGINS_SCHEME}://${id}/${path.split('/').map(encodeURIComponent).join('/')}?v=${plugin.version}`;
      }

      async loadData(): Promise<unknown> {
        const json = await bridge.loadPluginData(id);
        return json === null ? null : JSON.parse(json);
      }

      async saveData(data: unknown): Promise<void> {
        await bridge.savePluginData(id, JSON.stringify(data ?? null));
      }
    }

    class Notice {
      readonly text: string;

      constructor(text: string) {
        this.text = String(text);
        toast({ text: this.text });
      }
    }

    return { Plugin, Notice, Setting: createSetting(guard) };
  }

  return store;
}

async function loadCode(id: string, version: number): Promise<PluginCode> {
  const url = `${PLUGINS_SCHEME}://${id}/main.js?v=${version}`;
  const { default: code } = (await import(/* @vite-ignore */ url)) as { default: PluginCode };
  return code;
}

function addStyles(id: string, version: number): () => void {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = `${PLUGINS_SCHEME}://${id}/styles.css?v=${version}`;
  link.dataset['plugin'] = id;
  document.head.append(link);
  return () => link.remove();
}

/** Both `module.exports = …` and what bundlers make of `export default …`. */
function exportedClass(exports: unknown): (new (app: import('amethyst').App, manifest: import('amethyst').Manifest) => Plugin) | undefined {
  const inside = typeof exports === 'object' && exports !== null && 'default' in exports ? exports.default : exports;
  return typeof inside === 'function' ? (inside as ReturnType<typeof exportedClass>) : undefined;
}

type Guard = <Args extends unknown[]>(work: (...args: Args) => unknown) => (...args: Args) => void;

function guardRender(render: Render, guard: Guard): Render {
  return (element) => {
    let leave: void | (() => void);
    guard(() => {
      leave = render(element);
    })();
    return () => {
      if (typeof leave === 'function') guard(leave)();
    };
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
