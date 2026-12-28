import { FILES_SCHEME } from './files';

/** Where the page gets the song with this ID. */
export function songAddress(id: string): string {
  return `${FILES_SCHEME}://song/${id}`;
}

/** The page fills in `{w}`, as it does for Apple's pictures. A new version makes it forget the old picture. */
export function coverAddress(id: string, version: number): string {
  return `${FILES_SCHEME}://cover/${id}?v=${version}&size={w}`;
}
