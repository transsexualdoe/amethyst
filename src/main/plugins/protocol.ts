import { readFile } from 'node:fs/promises';
import { contentType, resolveAsset } from '../app-files';
import { CODE_FILE } from './package';

interface PluginRequestOptions {
  /** The folder of a plugin, if it may run. */
  find: (id: string) => string | null;
  /** The only page that may use the answers. */
  origin: string;
}

/**
 * Answers `amethyst-plugin://<id>/<file>`. The code arrives as a function that
 * is given `module`, `exports` and `require`, as in Obsidian. So the page can
 * hand each plugin its own copy of the interface, without needing `eval`.
 */
export async function answerPluginRequest(request: Request, { find, origin }: PluginRequestOptions): Promise<Response> {
  if (request.method !== 'GET') return new Response(null, { status: 405 });
  const { host, pathname } = new URL(request.url);
  const folder = find(host);
  const path = folder && resolveAsset(folder, pathname);
  if (!path) return new Response(null, { status: 404 });
  try {
    const contents = await readFile(path);
    return new Response(pathname === `/${CODE_FILE}` ? wrap(contents.toString('utf8')) : new Uint8Array(contents), {
      headers: {
        'Content-Type': contentType(path),
        'Access-Control-Allow-Origin': origin,
        'X-Content-Type-Options': 'nosniff',
        // Plugins change while someone works on them.
        'Cache-Control': 'no-store',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

/** Everything goes on the first line, so that line numbers in errors are right. */
function wrap(code: string): string {
  return `export default function (module, exports, require) {${code.replace(/^\uFEFF/, '')}\n}`;
}
