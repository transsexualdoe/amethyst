/** The same as in `src/shared`, for a WebView, which only knows the web's own addresses. */

/** Never loaded by the page: Android plays the song, and is told by this which one. */
export function songAddress(id: string): string {
  return `/files/song/${id}`;
}

export function coverAddress(id: string, version: number): string {
  return `/files/cover/${id}?v=${version}&size={w}`;
}
