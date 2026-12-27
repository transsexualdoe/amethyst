/** Pages loaded from Apple Music in this session, so going back shows them at once. */
const MAX_PAGES = 60;
const pages = new Map<string, { data: unknown; loadedAt: number }>();

export function savedPage<T>(key: string): { data: T; loadedAt: number } | undefined {
  return pages.get(key) as { data: T; loadedAt: number } | undefined;
}

export function savePage(key: string, data: unknown): void {
  pages.delete(key);
  pages.set(key, { data, loadedAt: Date.now() });
  if (pages.size > MAX_PAGES) pages.delete(pages.keys().next().value!);
}

export function forgetPage(key: string): void {
  pages.delete(key);
}

/** For signing in or out: many pages are personal. */
export function forgetAllPages(): void {
  pages.clear();
}
