import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { PluginManifest } from '@shared/plugins';
import { unzipSync } from 'fflate';
import { z } from 'zod';

export const MANIFEST_FILE = 'manifest.json';
export const CODE_FILE = 'main.js';
export const STYLES_FILE = 'styles.css';
/** What the plugin saved. It belongs to this PC, so it is never taken over from elsewhere. */
export const DATA_FILE = 'data.json';

const MAX_BYTES = 50 * 1024 * 1024;
const MAX_FILES = 2_000;

/** Says in plain words why something is not a plugin that can be used. */
export class PluginProblem extends Error {}

const text = (max: number) => z.string().trim().min(1).max(max);

const manifestSchema: z.ZodType<PluginManifest> = z.object({
  // Also the name of its folder, and the host in its addresses.
  id: z.string().regex(/^[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?$/, 'use only a-z, 0-9 and hyphens'),
  name: text(80),
  version: z.string().regex(/^\d+\.\d+\.\d+/, 'write it like 1.0.0'),
  description: text(500),
  author: text(80),
  authorUrl: z.url({ protocol: /^https$/ }).max(500).optional(),
  minAppVersion: z.string().regex(/^\d+\.\d+\.\d+$/, 'write it like 1.0.0').optional(),
});

export function parseManifest(contents: string): PluginManifest {
  let value: unknown;
  try {
    value = JSON.parse(contents.replace(/^\uFEFF/, ''));
  } catch {
    throw new PluginProblem(`Its ${MANIFEST_FILE} is damaged.`);
  }
  const parsed = manifestSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  const [issue] = parsed.error.issues;
  const field = issue?.path.join('.');
  throw new PluginProblem(`Its ${MANIFEST_FILE} is not right${field ? ` at “${field}”` : ''}: ${issue?.message ?? 'unknown'}.`);
}

export async function readManifest(folder: string): Promise<PluginManifest> {
  let contents: string;
  try {
    contents = await readFile(join(folder, MANIFEST_FILE), 'utf8');
  } catch {
    throw new PluginProblem(`It has no ${MANIFEST_FILE}.`);
  }
  const manifest = parseManifest(contents);
  if (!(await isFile(join(folder, CODE_FILE)))) throw new PluginProblem(NO_CODE);
  return manifest;
}

const NO_CODE = `It has no ${CODE_FILE}. If this is source code, build the plugin first or look for a finished download.`;

export interface PluginPackage {
  manifest: PluginManifest;
  /** Contents by path inside the plugin, with forward slashes. */
  files: Map<string, Uint8Array>;
}

/** Reads a plugin from a folder or a zip. Either may have one more folder around everything. */
export async function readPackage(path: string): Promise<PluginPackage> {
  const isFolder = (await stat(path)).isDirectory();
  const files = isFolder ? await readFolder(await findRoot(path)) : readZip(await readZipFile(path));
  const manifest = files.get(MANIFEST_FILE);
  if (!manifest) throw new PluginProblem(`There is no ${MANIFEST_FILE} in it, so it is not a plugin.`);
  if (!files.has(CODE_FILE)) throw new PluginProblem(NO_CODE);
  return { manifest: parseManifest(new TextDecoder().decode(manifest)), files };
}

export async function isFile(path: string): Promise<boolean> {
  return stat(path).then((it) => it.isFile(), () => false);
}

/** Finds out before anything is read, as the listener may have picked a huge folder by mistake. */
export async function findRoot(path: string): Promise<string> {
  if (await isFile(join(path, MANIFEST_FILE))) return path;
  for (const entry of await readdir(path, { withFileTypes: true })) {
    if (entry.isDirectory() && (await isFile(join(path, entry.name, MANIFEST_FILE)))) return join(path, entry.name);
  }
  throw new PluginProblem(`There is no ${MANIFEST_FILE} in it, so it is not a plugin.`);
}

async function readFolder(root: string): Promise<Map<string, Uint8Array>> {
  const files = new Map<string, Uint8Array>();
  let bytes = 0;
  const visit = async (folder: string): Promise<void> => {
    for (const entry of await readdir(join(root, folder), { withFileTypes: true })) {
      const path = folder ? `${folder}/${entry.name}` : entry.name;
      if (!isPart(path)) continue;
      if (entry.isDirectory()) await visit(path);
      if (!entry.isFile()) continue;
      bytes += (await stat(join(root, path))).size;
      checkSize(bytes, files.size + 1);
      files.set(path, await readFile(join(root, path)));
    }
  };
  await visit('');
  return files;
}

async function readZipFile(path: string): Promise<Uint8Array> {
  checkSize((await stat(path)).size, 1);
  return readFile(path);
}

function readZip(data: Uint8Array): Map<string, Uint8Array> {
  const names: string[] = [];
  let entries: Record<string, Uint8Array>;
  let root: string | undefined;
  try {
    // The first pass only reads the names.
    unzipSync(data, { filter: ({ name }) => (names.push(name), false) });
    root = names
      .filter((name) => /^([^/]+\/)?manifest\.json$/.test(name))
      .map((name) => name.slice(0, -MANIFEST_FILE.length))
      .sort((a, b) => a.length - b.length)[0];
    if (root === undefined) throw new PluginProblem(`There is no ${MANIFEST_FILE} in it, so it is not a plugin.`);
    const inside = root;
    let bytes = 0;
    let count = 0;
    entries = unzipSync(data, {
      filter: ({ name, originalSize }) => {
        if (!name.startsWith(inside) || name.endsWith('/') || !isPart(name.slice(inside.length))) return false;
        checkSize((bytes += originalSize), (count += 1));
        return true;
      },
    });
  } catch (error) {
    if (error instanceof PluginProblem) throw error;
    throw new PluginProblem('It is not a zip file that can be read.');
  }
  const start = root.length;
  return new Map(Object.entries(entries).map(([name, contents]) => [name.slice(start), contents]));
}

/** Leaves out what developers keep beside a plugin. Names that lead out of its folder are refused. */
function isPart(path: string): boolean {
  const parts = path.split('/');
  if (/[\0\\:]/.test(path) || parts.includes('..') || parts.includes('')) {
    throw new PluginProblem('It has files with names that are not allowed.');
  }
  return path !== DATA_FILE && !parts.some((part) => part.startsWith('.') || part === 'node_modules');
}

function checkSize(bytes: number, files: number): void {
  if (bytes > MAX_BYTES || files > MAX_FILES) throw new PluginProblem('It is too big for a plugin (more than 50 MB or 2,000 files).');
}
