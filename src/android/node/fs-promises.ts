import { device } from '../device';
import { dirname, join } from './path';

/** The part of `node:fs/promises` that Amethyst uses. The Android app does the work. */

interface FileFacts {
  size: number;
  mtimeMs: number;
  /** When Android first saw the file; 0 if it does not know. */
  addedMs: number;
}

type ListedEntry = { name: string } & ({ isFolder: true } | ({ isFolder: false } & FileFacts));

/** By folder, then by name. Asking for thousands of songs one by one would take long. */
const listed = new Map<string, Map<string, FileFacts>>();

export async function readdir(folder: string, _options: { withFileTypes: true }) {
  const entries = await device().host.call<ListedEntry[]>('fs.list', { path: folder });
  listed.set(folder, new Map(entries.flatMap((entry) => (entry.isFolder ? [] : [[join(folder, entry.name), entry]]))));
  return entries.map(({ name, isFolder }) => ({ name, isFile: () => !isFolder, isDirectory: () => isFolder }));
}

/** For files in a folder that was listed, what was known then. */
export async function stat(path: string) {
  const { size, mtimeMs, addedMs } =
    listed.get(dirname(path))?.get(path) ?? (await device().host.call<FileFacts>('fs.stat', { path }));
  return { size, mtimeMs, birthtimeMs: addedMs };
}

export function readFile(path: string, _encoding: 'utf8'): Promise<string> {
  return device().host.call('fs.read', { path });
}

export async function open(path: string, _flags: 'w') {
  return {
    /** Android waits until the file is on disk, so there is nothing left to do for `sync`. */
    writeFile: (text: string, _encoding: 'utf8') => device().host.call<void>('fs.write', { path, text }),
    sync: async () => undefined,
    close: async () => undefined,
  };
}

export function rename(from: string, to: string): Promise<void> {
  return device().host.call('fs.rename', { from, to });
}

export function rm(path: string, _options: { force: true }): Promise<void> {
  return device().host.call('fs.remove', { path });
}

/** The app's own folder is always there. */
export async function mkdir(_path: string, _options: { recursive: true }): Promise<void> {}
