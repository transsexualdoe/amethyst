/** The part of `node:path` that Amethyst uses, for the paths of Android. */
export const sep = '/';

export function basename(path: string, suffix = ''): string {
  const name = path.replace(/\/+$/, '').split('/').at(-1) ?? '';
  return suffix && name !== suffix && name.endsWith(suffix) ? name.slice(0, -suffix.length) : name;
}

export function dirname(path: string): string {
  const trimmed = path.replace(/(?<=.)\/+$/, '');
  const slash = trimmed.lastIndexOf('/');
  if (slash === -1) return '.';
  return slash === 0 ? '/' : trimmed.slice(0, slash);
}

/** With the dot. A name that only starts with a dot has none. */
export function extname(path: string): string {
  const name = basename(path);
  const dot = name.lastIndexOf('.');
  return dot > 0 && name !== '..' ? name.slice(dot) : '';
}

export function join(...parts: string[]): string {
  return normalize(parts.filter(Boolean).join('/')) || '.';
}

/** There is no current folder on a phone, so the path has to start at the top already. */
export function resolve(path: string): string {
  return normalize(`/${path}`).replace(/(?<=.)\/$/, '');
}

function normalize(path: string): string {
  const isAbsolute = path.startsWith('/');
  const names: string[] = [];
  for (const name of path.split('/')) {
    if (name === '' || name === '.') continue;
    if (name !== '..') names.push(name);
    else if (names.length > 0 && names.at(-1) !== '..') names.pop();
    else if (!isAbsolute) names.push(name);
  }
  const ending = path.endsWith('/') && names.length > 0 ? '/' : '';
  return `${isAbsolute ? '/' : ''}${names.join('/')}${ending}`;
}
