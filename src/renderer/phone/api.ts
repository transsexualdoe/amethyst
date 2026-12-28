import type { ListenEvent } from '@shared/listen-tracker';
import type { PhoneLibrary } from '@shared/phone';

// A PC that has gone to sleep can leave a request hanging for minutes.
async function request(path: string, init?: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);
  try {
    return await fetch(path, { ...init, signal: controller.signal, cache: 'no-store' });
  } finally {
    clearTimeout(timeout);
  }
}

export async function pair(code: string): Promise<boolean> {
  const response = await request('/pair', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  if (response.status === 403) return false;
  if (!response.ok) throw new Error('Pairing failed');
  return true;
}

export async function getLibrary(): Promise<PhoneLibrary | null> {
  const response = await request('/library');
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Library unavailable');
  return response.json();
}

/** Lets the PC count a song. Losing one is not worth a message to the listener. */
export async function tellHeard(id: string, event: ListenEvent): Promise<void> {
  await request('/heard', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id, event }),
    // Still arrives when the page is closed right after.
    keepalive: true,
  }).catch(() => undefined);
}

export async function hasAccess(): Promise<boolean> {
  const response = await request('/library', { method: 'HEAD' });
  if (response.status === 401) return false;
  if (!response.ok) throw new Error('PC unavailable');
  return true;
}
