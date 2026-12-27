import type { PluginsReport } from '@shared/plugins';
import type { Track } from '@shared/track';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { create } from 'zustand';
import { createPluginsStore, type PluginCode } from '@/plugins/store';

const song = (id: string): Track => ({
  id,
  source: 'file',
  title: `Song ${id}`,
  artist: 'Juniper Static',
  album: 'Night Maps',
  durationMs: 60_000,
  explicit: false,
});

function start(code: Record<string, PluginCode>, options: { on?: string[]; isAllowed?: boolean; isSafeMode?: boolean } = {}) {
  const data = new Map<string, string>();
  const starting: (string | null)[] = [];
  let report: PluginsReport = {
    isAllowed: options.isAllowed ?? true,
    isSafeMode: options.isSafeMode ?? false,
    plugins: Object.keys(code).map((id) => ({
      manifest: { id, name: id.toUpperCase(), version: '1.0.0', description: '', author: '' },
      isOn: (options.on ?? Object.keys(code)).includes(id),
      hasStyles: id === 'styled',
    })),
    unreadable: [],
    blamed: null,
  };
  const change = async (patch: Partial<PluginsReport>) => (report = { ...report, ...patch });
  const entry = (track: Track) => ({ key: track.id, track });
  const player = create(() => ({
    current: null as { key: string; track: Track } | null,
    entries: [] as { key: string; track: Track }[],
    position: -1,
    status: 'idle' as 'idle' | 'playing' | 'paused',
    durationMs: 60_000,
    volume: 0.5,
    playCounts: { a: 4 } as Record<string, number>,
    currentTime: () => 12,
    toggle: vi.fn(async () => {}),
  }));
  const library = create(() => ({ songs: [song('a')] as readonly Track[] }));
  const toast = vi.fn();
  const store = createPluginsStore({
    initial: report,
    appVersion: '1.0.1',
    bridge: {
      allowPlugins: (isAllowed) => change({ isAllowed }),
      turnPlugin: (id, isOn) =>
        change({ plugins: report.plugins.map((it) => (it.manifest.id === id ? { ...it, isOn } : it)) }),
      importPlugin: async () => ({ result: { state: 'imported', id: 'one', name: 'ONE', isUpdate: true }, report }),
      removePlugin: (id) => change({ plugins: report.plugins.filter((it) => it.manifest.id !== id) }),
      rescanPlugins: () => change({}),
      setStartingPlugin: async (id) => void starting.push(id),
      loadPluginData: async (id) => data.get(id) ?? null,
      savePluginData: async (id, json) => void data.set(id, json),
      openPluginsFolder: async () => {},
      openDevTools: async () => {},
      openExternal: async () => {},
    },
    load: async (id) => code[id]!,
    player: player as never,
    library: library as never,
    playlists: create(() => ({ local: [] })) as never,
    toast,
    navigate: vi.fn(),
  });
  const { getState } = store;
  return { store, getState, player, library, toast, data, starting, entry };
}

// The styles themselves are not loaded here.
Object.assign((window as unknown as { happyDOM: { settings: object } }).happyDOM.settings, {
  handleDisabledFileLoadingAsSuccess: true,
});

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

describe('plugins in the page', () => {
  test('starts what is on, and takes everything away again', async () => {
    const calls: string[] = [];
    const app = start({
      styled: (module, _exports, require) => {
        const { Plugin } = require('amethyst') as typeof import('amethyst');
        module.exports = class extends Plugin {
          override onload() {
            calls.push(`load ${this.manifest.name} ${this.app.version}`);
            this.addCommand({ id: 'go', name: 'Go', run: () => calls.push('go') });
            this.addPage({ id: 'page', name: 'Page', render: () => {} });
            this.addSongMenuItem({ name: 'Item', run: (songs) => calls.push(`item ${songs.length}`) });
            this.addSettings(() => {});
            this.registerInterval(() => calls.push('tick'), 5);
            this.registerDomEvent(window, 'plugin-test', () => calls.push('event'));
            this.register(() => calls.push('cleaned up'));
          }
          override onunload() {
            calls.push('unload');
          }
        };
      },
      off: () => calls.push('never'),
    }, { on: ['styled'] });
    await app.getState().start();

    const { commands, pages, menuItems, settings, running } = app.getState();
    expect(running).toEqual(['styled']);
    expect(commands).toMatchObject([{ key: 'styled:go', name: 'Go', plugin: 'STYLED' }]);
    expect(pages).toMatchObject([{ key: 'styled:page', name: 'Page' }]);
    expect(Object.keys(settings)).toEqual(['styled']);
    commands[0]!.run();
    menuItems[0]!.run([song('a')]);
    window.dispatchEvent(new Event('plugin-test'));
    await vi.waitFor(() => expect(calls).toContain('tick'));
    expect(calls).toEqual(expect.arrayContaining(['load STYLED 1.0.1', 'go', 'item 1', 'event']));
    expect(document.querySelector('link[data-plugin="styled"]')?.getAttribute('href')).toContain('amethyst-plugin://styled/styles.css');
    expect(app.starting).toEqual(['styled', null]);

    await app.getState().turn('styled', false);
    expect(app.getState()).toMatchObject({ commands: [], pages: [], menuItems: [], settings: {}, running: [] });
    expect(calls.slice(-2)).toEqual(['unload', 'cleaned up']);
    expect(document.querySelector('link[data-plugin]')).toBeNull();
    const before = calls.length;
    window.dispatchEvent(new Event('plugin-test'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toHaveLength(before);
  });

  test('runs nothing without permission, or in safe mode', async () => {
    const run = vi.fn();
    const forbidden = start({ one: run }, { isAllowed: false });
    await forbidden.getState().start();
    const safe = start({ one: run }, { isSafeMode: true });
    await safe.getState().start();
    expect(run).not.toHaveBeenCalled();

    await forbidden.getState().allow(true);
    expect(run).toHaveBeenCalledOnce();
  });

  test('keeps the others going when one is broken, and says what is wrong', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const unloaded = vi.fn();
    const app = start({
      crash: () => {
        throw new Error('no such thing');
      },
      empty: () => {},
      late: (module, _exports, require) => {
        const { Plugin } = require('amethyst') as typeof import('amethyst');
        module.exports = class extends Plugin {
          override async onload() {
            this.addCommand({ id: 'x', name: 'X', run: () => {} });
            await Promise.resolve();
            throw new Error('too late');
          }
          override onunload() {
            unloaded();
          }
        };
      },
      obsidian: (_module, _exports, require) => void require('obsidian'),
      fine: (module, _exports, require) => {
        const { Plugin } = require('amethyst') as typeof import('amethyst');
        // What bundlers write for `export default`.
        module.exports = {
          default: class extends Plugin {
            override onload() {
              this.addCommand({ id: 'fail', name: 'Fail', run: async () => Promise.reject(new Error('oh no')) });
            }
          },
        };
      },
    });
    await app.getState().start();
    await vi.waitFor(() => expect(Object.keys(app.getState().failures)).toHaveLength(4));
    const { failures, running, commands } = app.getState();
    expect(failures).toEqual({
      crash: 'no such thing',
      empty: expect.stringContaining('extends Plugin'),
      late: 'too late',
      obsidian: expect.stringContaining('obsidian'),
    });
    expect(running).toEqual(['fine']);
    expect(unloaded).toHaveBeenCalledOnce();
    expect(commands.map(({ name }) => name)).toEqual(['Fail']);
    expect(app.starting.at(-1)).toBeNull();

    commands[0]!.run();
    await vi.waitFor(() => expect(app.toast).toHaveBeenCalledWith({ text: '“FINE” had a problem: oh no', tone: 'problem' }));
    // Another try starts from the beginning.
    await app.getState().turn('crash', false);
    expect(app.getState().failures).not.toHaveProperty('crash');
    vi.restoreAllMocks();
  });

  test('shows plugins the music, and tells them when it changes', async () => {
    let plugin!: { app: import('amethyst').App };
    const heard: unknown[] = [];
    const app = start({
      one: (module, _exports, require) => {
        const { Plugin } = require('amethyst') as typeof import('amethyst');
        module.exports = class extends Plugin {
          override onload() {
            plugin = { app: this.app };
            this.on('song-change', (current) => heard.push(current?.title ?? null));
            this.on('play-change', (isPlaying) => heard.push(isPlaying));
            this.on('library-change', (songs) => heard.push(songs.length));
          }
        };
      },
    });
    await app.getState().start();
    const { player, library } = plugin.app;
    expect(player.song).toBeNull();
    app.player.setState({
      current: app.entry(song('a')),
      entries: [app.entry(song('a')), app.entry(song('b'))],
      position: 0,
      status: 'playing',
    });
    app.player.setState({ volume: 0.7 });
    app.player.setState({ status: 'paused' });
    app.library.setState({ songs: [song('a'), song('b')] });
    app.player.setState({ current: null, entries: [], position: -1, status: 'idle' });
    expect(heard).toEqual(['Song a', true, false, 2, null]);
    expect(player).toMatchObject({ song: null, isPlaying: false, position: 12, duration: 60, volume: 0.7 });
    expect(player.playCount(song('a'))).toBe(4);
    expect(library.songs).toHaveLength(2);
    await player.toggle();
    expect(app.player.getState().toggle).toHaveBeenCalled();
  });

  test('keeps data, and starts an updated plugin again', async () => {
    const seen: unknown[] = [];
    const app = start({
      one: (module, _exports, require) => {
        const { Plugin } = require('amethyst') as typeof import('amethyst');
        module.exports = class extends Plugin {
          override async onload() {
            const data = await this.loadData();
            seen.push(data);
            await this.saveData({ starts: (data?.starts ?? 0) + 1 });
          }
        };
      },
    });
    await app.getState().start();
    await vi.waitFor(() => expect(app.data.get('one')).toBe('{"starts":1}'));
    await app.getState().importFrom('zip');
    await vi.waitFor(() => expect(app.data.get('one')).toBe('{"starts":2}'));
    await app.getState().reload();
    await vi.waitFor(() => expect(app.data.get('one')).toBe('{"starts":3}'));
    expect(seen).toEqual([null, { starts: 1 }, { starts: 2 }]);
  });
});
