/** Small choices that only matter to this window, such as the volume. */
const PREFIX = 'amethyst.';

export function readPref<T extends object>(name: string, fallback: T): T {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PREFIX + name) ?? 'null');
    return typeof saved === 'object' && saved !== null ? { ...fallback, ...saved } : fallback;
  } catch {
    return fallback;
  }
}

export function writePref(name: string, value: object): void {
  try {
    localStorage.setItem(PREFIX + name, JSON.stringify(value));
  } catch {
    // Without storage the choice simply lasts until the app is closed.
  }
}
