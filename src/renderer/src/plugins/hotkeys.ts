interface Hotkey {
  ctrl: boolean;
  alt: boolean;
  shift: boolean;
  key: string;
}

/** Whether a key press is the hotkey, written like `Ctrl+Shift+L`. */
export function matchesHotkey(hotkey: string, event: KeyboardEvent): boolean {
  const { ctrl, alt, shift, key } = parse(hotkey);
  if ((event.ctrlKey || event.metaKey) !== ctrl || event.altKey !== alt || event.shiftKey !== shift) return false;
  // On some keyboards the number row writes something else.
  return event.key.toLowerCase() === key || (/^\d$/.test(key) && event.code === `Digit${key}`);
}

/** Why a hotkey cannot be used, or `null` if it can. */
export function hotkeyProblem(hotkey: string): string | null {
  const { ctrl, alt, key } = parse(hotkey);
  if (!key) return `The hotkey “${hotkey}” has no key.`;
  if (!ctrl && !alt && !/^f\d{1,2}$/.test(key)) return `The hotkey “${hotkey}” needs Ctrl or Alt.`;
  return null;
}

function parse(hotkey: string): Hotkey {
  const parts = hotkey.split('+').map((part) => part.trim().toLowerCase());
  const key = parts.pop() ?? '';
  return { ctrl: parts.includes('ctrl'), alt: parts.includes('alt'), shift: parts.includes('shift'), key };
}
